import test from "node:test";
import assert from "node:assert/strict";
import type { Octokit } from "@octokit/rest";
import { GitHubService } from "./github-service.js";

test("fetches PR metadata and changed-file patches", async () => {
  const calls: unknown[] = [];
  const octokit = {
    pulls: {
      get: async () => ({
        data: {
          title: "Add demo validation",
          body: "Adds validation",
          head: { sha: "abc123" },
        },
      }),
      listFiles: async () => [
        { filename: "src/example.ts", status: "modified", patch: "@@ -1 +1 @@\n-old()\n+new()" },
      ],
    },
    paginate: async (method: unknown) => {
      calls.push(method);
      return [
        { filename: "src/example.ts", status: "modified", patch: "@@ -1 +1 @@\n-old()\n+new()" },
      ];
    },
  } as unknown as Octokit;

  const service = new GitHubService(octokit);
  const metadata = await service.getPullRequest("owner", "repo", 12);

  assert.equal(metadata.owner, "owner");
  assert.equal(metadata.repo, "repo");
  assert.equal(metadata.number, 12);
  assert.equal(metadata.headSha, "abc123");
  assert.equal(metadata.files[0]?.filename, "src/example.ts");
  assert.equal(calls.length, 1);
});

test("publishes a COMMENT review with the head SHA", async () => {
  let request: unknown;
  const octokit = {
    pulls: {
      createReview: async (value: unknown) => {
        request = value;
        return { data: { id: 1 } };
      },
    },
  } as unknown as Octokit;

  const service = new GitHubService(octokit);
  await service.publishReview(
    "owner",
    "repo",
    12,
    "abc123",
    "summary",
    [{ path: "src/example.ts", line: 1, body: "fix it" }],
  );

  const reviewRequest = request as {
    owner: string;
    repo: string;
    pull_number: number;
    commit_id: string;
    event: string;
    body: string;
    comments: Array<{ path: string; line: number; body: string }>;
    request: { signal: AbortSignal };
  };

  assert.equal(reviewRequest.owner, "owner");
  assert.equal(reviewRequest.repo, "repo");
  assert.equal(reviewRequest.pull_number, 12);
  assert.equal(reviewRequest.commit_id, "abc123");
  assert.equal(reviewRequest.event, "COMMENT");
  assert.equal(reviewRequest.body, "summary");
  assert.deepEqual(reviewRequest.comments, [
    { path: "src/example.ts", line: 1, body: "fix it" },
  ]);
  assert.ok(reviewRequest.request.signal instanceof AbortSignal);
});

test("review publication timeout aborts the captured request signal", async () => {
  let capturedSignal: AbortSignal | undefined;
  const octokit = {
    pulls: {
      createReview: async (value: unknown) => {
        capturedSignal = (value as {
          request: { signal: AbortSignal };
        }).request.signal;
        return new Promise(() => {});
      },
    },
  } as unknown as Octokit;

  const service = new GitHubService(octokit, 5);
  await assert.rejects(
    service.publishReview("owner", "repo", 12, "abc123", "summary", []),
    /may already have been accepted/,
  );

  assert.ok(capturedSignal);
  assert.equal(capturedSignal.aborted, true);
});

test("pull request metadata timeout aborts the captured request signal", async () => {
  let capturedSignal: AbortSignal | undefined;
  const octokit = {
    pulls: {
      get: async (value: unknown) => {
        capturedSignal = (value as {
          request: { signal: AbortSignal };
        }).request.signal;
        return new Promise(() => {});
      },
      listFiles: async () => [],
    },
    paginate: async () => [],
  } as unknown as Octokit;

  const service = new GitHubService(octokit, 5);
  await assert.rejects(
    service.getPullRequest("owner", "repo", 12),
    /pull request metadata timed out/,
  );

  assert.ok(capturedSignal);
  assert.equal(capturedSignal.aborted, true);
});

test("pagination timeout aborts the captured request signal", async () => {
  let capturedSignal: AbortSignal | undefined;
  const octokit = {
    pulls: {
      get: async () => ({
        data: { title: "PR", body: "", head: { sha: "abc123" } },
      }),
      listFiles: async () => [],
    },
    paginate: async (_method: unknown, value: unknown) => {
      capturedSignal = (value as {
        request: { signal: AbortSignal };
      }).request.signal;
      return new Promise(() => {});
    },
  } as unknown as Octokit;

  const service = new GitHubService(octokit, 5);
  await assert.rejects(
    service.getPullRequest("owner", "repo", 12),
    /pull request files timed out/,
  );

  assert.ok(capturedSignal);
  assert.equal(capturedSignal.aborted, true);
});

test("failed concurrent metadata leaves sibling cancellation as a remaining improvement", async () => {
  let metadataSignal: AbortSignal | undefined;
  let paginationSignal: AbortSignal | undefined;
  const octokit = {
    pulls: {
      get: async (value: unknown) => {
        metadataSignal = (value as {
          request: { signal: AbortSignal };
        }).request.signal;
        throw Object.assign(new Error("metadata failed"), { status: 500 });
      },
      listFiles: async () => [],
    },
    paginate: async (_method: unknown, value: unknown) => {
      paginationSignal = (value as {
        request: { signal: AbortSignal };
      }).request.signal;
      return new Promise(() => {});
    },
  } as unknown as Octokit;

  const service = new GitHubService(octokit, 50);
  await assert.rejects(
    service.getPullRequest("owner", "repo", 12),
  );

  assert.ok(metadataSignal);
  assert.ok(paginationSignal);
  assert.equal(paginationSignal.aborted, false);
});
