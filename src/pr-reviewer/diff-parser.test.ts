import test from "node:test";
import assert from "node:assert/strict";
import { isValidChangedLine, parsePullDiff } from "./diff-parser.js";
import { parseAndValidateReview } from "./review-validator.js";

test("parses added lines from GitHub patches", () => {
  const diffs = parsePullDiff([{
    filename: "src/example.ts",
    status: "modified",
    patch: "@@ -10,3 +10,4 @@\n const a = 1;\n+const b = 2;\n const c = 3;\n+const d = 4;",
  }]);

  assert.equal(diffs[0]?.changedLines.has(11), true);
  assert.equal(diffs[0]?.changedLines.has(13), true);
  assert.equal(isValidChangedLine(diffs[0]!, 12), false);
});

test("rejects findings outside changed files and changed lines", () => {
  const diffs = parsePullDiff([{
    filename: "src/example.ts",
    status: "modified",
    patch: "@@ -1,2 +1,2 @@\n-old()\n+new()",
  }]);

  const review = parseAndValidateReview(JSON.stringify({
    summary: "One changed line needs attention.",
    findings: [
      {
        category: "bug",
        severity: "high",
        file: "src/example.ts",
        line: 1,
        description: "The replacement may throw unexpectedly.",
        suggestedFix: "Add an explicit guard before calling new().",
      },
      {
        category: "security",
        severity: "critical",
        file: "src/other.ts",
        line: null,
        description: "This is outside the submitted diff.",
        suggestedFix: "Do not report unrelated files.",
      },
    ],
  }), diffs);

  assert.equal(review.findings.length, 1);
  assert.equal(review.findings[0]?.file, "src/example.ts");
});

test("rejects malformed Gemini JSON", () => {
  assert.throws(() => parseAndValidateReview("{bad", []), SyntaxError);
});

test("accepts fenced JSON and rejects unknown response fields", () => {
  const diffs = parsePullDiff([{
    filename: "src/example.ts",
    status: "modified",
    patch: "@@ -1 +1 @@\n-old()\n+new()",
  }]);

  const review = parseAndValidateReview("```json\n" + JSON.stringify({
    summary: "The changed call needs a guard.",
    findings: [{
      category: "bug",
      severity: "high",
      file: "src/example.ts",
      line: 1,
      description: "The call may fail under invalid input.",
      suggestedFix: "Validate the input before calling new().",
    }],
  }) + "\n```", diffs);

  assert.equal(review.findings.length, 1);
  assert.throws(() => parseAndValidateReview(JSON.stringify({
    summary: "The changed call needs a guard.",
    unexpected: true,
    findings: [],
  }), diffs));
});
