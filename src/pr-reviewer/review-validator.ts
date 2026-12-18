import { FindingSchema, ReviewResultSchema, type Finding, type ReviewResult } from "./review-schema.js";
import { isValidChangedLine, type ParsedDiff } from "./diff-parser.js";

export function parseAndValidateReview(text: string, diffs: ParsedDiff[]): ReviewResult {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const parsed = JSON.parse(cleaned) as unknown;
  const review = ReviewResultSchema.parse(parsed);

  const changedFiles = new Map(diffs.map((diff) => [diff.filename, diff]));
  const findings: Finding[] = [];

  for (const finding of review.findings) {
    const diff = changedFiles.get(finding.file);
    if (!diff) continue;
    if (finding.line !== null && !isValidChangedLine(diff, finding.line)) continue;
    findings.push(FindingSchema.parse(finding));
  }

  return { summary: review.summary, findings };
}
