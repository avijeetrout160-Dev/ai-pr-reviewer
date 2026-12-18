import { generateAIResponse } from "../services/gemini.service.js";
import { parsePullDiff } from "./diff-parser.js";
import { GitHubService, type PullRequestMetadata } from "./github-service.js";
import { buildReviewPrompt } from "./review-prompt.js";
import { formatInlineComment, formatReviewBody } from "./review-formatter.js";
import { parseAndValidateReview } from "./review-validator.js";

export async function runPullRequestReview(
  github: GitHubService,
  metadata: PullRequestMetadata,
  rules: string[] = [],
): Promise<{ findingCount: number; skippedDuplicate: boolean }> {
  const diffs = parsePullDiff(metadata.files);
  const prompt = buildReviewPrompt(metadata.title, metadata.body, diffs, rules);
  const aiText = await generateAIResponse(prompt, {
    responseMimeType: "application/json",
  });
  const review = parseAndValidateReview(aiText, diffs);

  const existingReviews = await github.listReviews(
    metadata.owner,
    metadata.repo,
    metadata.number,
  );
  const marker = `<!-- kombee-pr-review:${metadata.headSha}`;
  const alreadyReviewed = existingReviews.some((review) =>
    typeof review.body === "string" && review.body.includes(marker),
  );
  if (alreadyReviewed) {
    return { findingCount: review.findings.length, skippedDuplicate: true };
  }

  const inlineComments = review.findings
    .filter((finding) => finding.line !== null)
    .map((finding) => ({
      path: finding.file,
      line: finding.line as number,
      body: formatInlineComment(finding, metadata.headSha),
    }));

  await github.publishReview(
    metadata.owner,
    metadata.repo,
    metadata.number,
    metadata.headSha,
    formatReviewBody(review, metadata.headSha),
    inlineComments,
  );

  return { findingCount: review.findings.length, skippedDuplicate: false };
}
