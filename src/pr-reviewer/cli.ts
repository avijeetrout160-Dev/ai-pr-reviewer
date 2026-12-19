import "dotenv/config";
import { readFile } from "node:fs/promises";
import { Octokit } from "@octokit/rest";
import { GitHubService } from "./github-service.js";
import { runPullRequestReview } from "./review-orchestrator.js";

function readArg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main(): Promise<void> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error("GITHUB_TOKEN is required.");

  const owner = readArg("owner");
  const repo = readArg("repo");
  const prValue = readArg("pr");
  if (!owner || !repo || !prValue) {
    throw new Error("Usage: npm run pr-review -- --owner <owner> --repo <repo> --pr <number>");
  }

  const number = Number(prValue);
  if (!Number.isInteger(number) || number <= 0) throw new Error("PR number must be positive.");

  let rules: string[] = [];
  try {
    const value = JSON.parse(await readFile("review-rules.json", "utf8")) as { rules?: unknown };
    if (Array.isArray(value.rules)) {
      rules = value.rules.filter((rule): rule is string => typeof rule === "string");
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  const github = new GitHubService(new Octokit({
    auth: token,
    request: { timeout: 30_000 },
  }));
  const metadata = await github.getPullRequest(owner, repo, number);
  const result = await runPullRequestReview(github, metadata, rules);
  console.log(JSON.stringify({ pr: number, ...result }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
