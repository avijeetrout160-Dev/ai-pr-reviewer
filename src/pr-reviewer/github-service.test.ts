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

  assert.deepEqual(request, {
    owner: "owner",
    repo: "repo",
    pull_number: 12,
    commit_id: "abc123",
    event: "COMMENT",
    body: "summary",
    comments: [{ path: "src/example.ts", line: 1, body: "fix it" }],
  });
});
