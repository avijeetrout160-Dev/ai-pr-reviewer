import { generateAIResponse } from "../services/gemini.service.js";
import { parsePullDiff } from "./diff-parser.js";
import { GitHubService, type PullRequestMetadata } from "./github-service.js";
import { buildReviewPrompt } from "./review-prompt.js";
import { formatInlineComment, formatReviewBody } from "./review-formatter.js";
import { parseAndValidateReview, partitionFindings } from "./review-validator.js";

export function shouldSkipDuplicateReview(
  reviews: Array<{ body?: string | null }>,
  headSha: string,
): boolean {
  const marker = `<!-- kombee-pr-review:${headSha}`;
  return reviews.some((review) =>
    typeof review.body === "string" && review.body.includes(marker),
  );
}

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
  const partitioned = partitionFindings(review, diffs);

  const existingReviews = await github.listReviews(
    metadata.owner,
    metadata.repo,
    metadata.number,
  );
  const alreadyReviewed = shouldSkipDuplicateReview(existingReviews, metadata.headSha);
  if (alreadyReviewed) {
    return { findingCount: review.findings.length, skippedDuplicate: true };
  }

  const inlineComments = partitioned.inlineFindings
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
    formatReviewBody(partitioned.review, metadata.headSha),
    inlineComments,
  );

  return { findingCount: review.findings.length, skippedDuplicate: false };
}
