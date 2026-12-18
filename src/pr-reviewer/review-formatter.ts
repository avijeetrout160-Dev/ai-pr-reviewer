import type { Finding, ReviewResult } from "./review-schema.js";

export function findingKey(finding: Finding): string {
  return `${finding.category}|${finding.file}|${finding.line ?? "general"}|${finding.description}`;
}

export function formatReviewBody(review: ReviewResult, headSha: string): string {
  const marker = `<!-- kombee-pr-review:${headSha} -->`;
  if (!review.findings.length) {
    return `${marker}\n## Kombee AI PR Review\n\n${review.summary}\n\nNo actionable findings were identified in this diff.`;
  }

  const lines = review.findings.map((finding) => {
    const location = `${finding.file}${finding.line ? `:${finding.line}` : ""}`;
    return `- **${finding.severity.toUpperCase()}** — ${finding.category} — \`${location}\`\n  ${finding.description}\n  **Suggested fix:** ${finding.suggestedFix}`;
  });

  return `${marker}\n## Kombee AI PR Review\n\n${review.summary}\n\n${lines.join("\n\n")}`;
}

export function formatInlineComment(finding: Finding, headSha: string): string {
  return `<!-- kombee-pr-review:${headSha}:${findingKey(finding)} -->\n**${finding.severity.toUpperCase()} — ${finding.category}**\n\n${finding.description}\n\n**Suggested fix:** ${finding.suggestedFix}`;
}
