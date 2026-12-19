import test from "node:test";
import assert from "node:assert/strict";
import type { Octokit } from "@octokit/rest";
import { GitHubService } from "./github-service.js";
import { shouldSkipDuplicateReview } from "./review-orchestrator.js";
import { parsePullDiff } from "./diff-parser.js";
import { parseAndValidateReview, partitionFindings } from "./review-validator.js";
import {
  generateAIResponseWithGenerator,
  formatGeminiTimeout,
  getHttpStatus,
  isTimeoutError,
  withTimeout,
} from "../services/gemini.service.js";

test("duplicate prevention recognizes repeated SHA marker reviews", () => {
  const sha = "abc123";
  assert.equal(shouldSkipDuplicateReview([
    { body: null },
    { body: `<!-- kombee-pr-review:${sha} -->\n## Review` },
  ], sha), true);
  assert.equal(shouldSkipDuplicateReview([{ body: "ordinary review" }], sha), false);
});

test("concurrent duplicate checks see the same SHA marker", async () => {
  const sha = "concurrent-sha";
  const reviews = [{ body: `<!-- kombee-pr-review:${sha} -->` }];
  const checks = await Promise.all([
    Promise.resolve(shouldSkipDuplicateReview(reviews, sha)),
    Promise.resolve(shouldSkipDuplicateReview(reviews, sha)),
  ]);
  assert.deepEqual(checks, [true, true]);
});

test("partition preserves summary-only findings and removes fake locations", () => {
  const diffs = parsePullDiff([{
    filename: "src/example.ts",
    status: "modified",
    patch: "@@ -1 +1,2 @@\n-old()\n+new()\n+guard()",
  }]);
  const review = parseAndValidateReview(JSON.stringify({
    summary: "The change needs edge-case coverage.",
    findings: [{
      category: "bug",
      severity: "medium",
      file: "src/example.ts",
      line: 99,
      description: "The overall implementation may fail on an omitted input.",
      suggestedFix: "Validate omitted input before using the changed code path.",
    }],
  }), diffs);

  const partitioned = partitionFindings(review, diffs);
  assert.equal(partitioned.inlineFindings.length, 0);
  assert.equal(partitioned.summaryFindings.length, 1);
  assert.equal(partitioned.summaryFindings[0]?.line, null);
});

test("invalid suggested fix is rejected even with an invalid line", () => {
  const diffs = parsePullDiff([{
    filename: "src/example.ts",
    status: "modified",
    patch: "@@ -1 +1,2 @@\n-old()\n+new()\n+guard()",
  }]);
  const review = parseAndValidateReview(JSON.stringify({
    summary: "The change needs review.",
    findings: [{
      category: "bug",
      severity: "medium",
      file: "src/example.ts",
      line: 99,
      description: "The implementation may return an unsafe value.",
      suggestedFix: "Keep the current behavior.",
    }],
  }), diffs);

  assert.equal(review.findings.length, 0);
});

test("Gemini timeout helper rejects without fabricating a response", async () => {
  await assert.rejects(
    withTimeout(new Promise(() => {}), 5),
    /timed out after 0\.005 seconds/,
  );
  assert.equal(isTimeoutError(new Error("Gemini request timed out after 30ms")), true);
});

test("Gemini default timeout format is 180 seconds", () => {
  assert.equal(
    formatGeminiTimeout(180_000),
    "Gemini request timed out after 180 seconds.",
  );
});

test("Gemini API status extraction identifies transient and permanent failures", () => {
  assert.equal(getHttpStatus({ status: 429 }), 429);
  assert.equal(getHttpStatus({ status: 401 }), 401);
  assert.equal(getHttpStatus({ message: 'Gemini error {"code":503}' }), 503);
});

test("Gemini retries transient status then succeeds", async () => {
  let attempts = 0;
  const text = await generateAIResponseWithGenerator(
    "Review this diff",
    { timeoutMs: 100, responseMimeType: "application/json" },
    async () => {
      attempts++;
      if (attempts < 3) {
        throw { status: 503 };
      }
      return { text: '{"summary":"ok","findings":[]}' };
    },
  );
  assert.match(text, /summary/);
  assert.equal(attempts, 3);
});

test("Gemini timeout is not retried", async () => {
  let attempts = 0;
  await assert.rejects(
    generateAIResponseWithGenerator(
      "Review this diff",
      { timeoutMs: 5 },
      async (params) => {
        attempts++;
        const config = params.config as { abortSignal: AbortSignal };
        return new Promise((_, reject) => {
          config.abortSignal.addEventListener("abort", () => {
            reject(new Error("Request aborted"));
          }, { once: true });
        });
      },
    ),
    /Gemini request timed out after 0\.005 seconds/,
  );
  assert.equal(attempts, 1);
});

test("GitHub pagination failure is surfaced", async () => {
  const octokit = {
    pulls: {
      get: async () => ({ data: { title: "PR", body: "", head: { sha: "abc" } } }),
      listFiles: async () => [],
    },
    paginate: async () => {
      throw new Error("GitHub pagination failed");
    },
  } as unknown as Octokit;

  const service = new GitHubService(octokit, 20);
  await assert.rejects(
    service.getPullRequest("owner", "repo", 1),
    /GitHub pagination failed/,
  );
});

test("GitHub pull request metadata timeout is surfaced", async () => {
  const octokit = {
    pulls: {
      get: async () => new Promise(() => {}),
      listFiles: async () => [],
    },
    paginate: async () => [],
  } as unknown as Octokit;

  const service = new GitHubService(octokit, 5);
  await assert.rejects(
    service.getPullRequest("owner", "repo", 1),
    /pull request metadata timed out/,
  );
});

test("GitHub pagination timeout is surfaced", async () => {
  const octokit = {
    pulls: {
      get: async () => ({
        data: { title: "PR", body: "", head: { sha: "abc" } },
      }),
      listFiles: async () => [],
    },
    paginate: async () => new Promise(() => {}),
  } as unknown as Octokit;

  const service = new GitHubService(octokit, 5);
  await assert.rejects(
    service.getPullRequest("owner", "repo", 1),
    /pull request files timed out/,
  );
});

test("GitHub API rate limit failure is surfaced safely", async () => {
  const octokit = {
    pulls: {
      get: async () => {
        const error = Object.assign(new Error("Forbidden"), { status: 403 });
        throw error;
      },
      listFiles: async () => [],
    },
    paginate: async () => [],
  } as unknown as Octokit;

  const service = new GitHubService(octokit, 20);
  await assert.rejects(
    service.getPullRequest("owner", "repo", 1),
    /rate limit or permission failure/,
  );
});

test("ambiguous GitHub review publication timeout is not retried", async () => {
  const octokit = {
    pulls: {
      createReview: async () => new Promise(() => {}),
    },
  } as unknown as Octokit;

  const service = new GitHubService(octokit, 5);
  await assert.rejects(
    service.publishReview("owner", "repo", 1, "abc", "summary", []),
    /may already have been accepted/,
  );
});
