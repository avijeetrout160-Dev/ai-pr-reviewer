import { FindingSchema, ReviewResultSchema, type Finding, type ReviewResult } from "./review-schema.js";
import { isValidChangedLine, type ParsedDiff } from "./diff-parser.js";

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function validateSuggestedFix(finding: Finding): boolean {
  const fix = normalize(finding.suggestedFix);
  const description = normalize(finding.description);

  if (fix.length < 15) return false;
  if (fix === description) return false;
  if (/^(leave|keep|do not change|skip|ignore) /.test(fix)) return false;

  if (
    finding.category === "security" &&
    /password|credential|authentication|secret/.test(description) &&
    /(direct string comparison|plaintext comparison|password ===|credential ===)/.test(fix)
  ) {
    return false;
  }

  if (
    finding.category === "security" &&
    /password|credential|authentication/.test(description) &&
    finding.severity === "low"
  ) {
    return false;
  }

  if (
    /authorization|privilege|role/.test(description) &&
    /(accept any role|any caller supplied role|allow all roles)/.test(fix)
  ) {
    return false;
  }

  if (
    /empty|blank|whitespace|zero length/.test(description) &&
    /(return all users|return all (?:records|results)|skip filtering)/.test(fix)
  ) {
    return false;
  }

  return true;
}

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
    if (!validateSuggestedFix(finding)) continue;
    findings.push(FindingSchema.parse(finding));
  }

  return { summary: review.summary, findings };
}
