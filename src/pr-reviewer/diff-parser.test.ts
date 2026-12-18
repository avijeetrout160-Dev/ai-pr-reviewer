import test from "node:test";
import assert from "node:assert/strict";
import { isValidChangedLine, parsePullDiff } from "./diff-parser.js";
import { parseAndValidateReview } from "./review-validator.js";
import { validateSuggestedFix } from "./review-validator.js";
import { buildReviewPrompt } from "./review-prompt.js";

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

test("mocked security findings are validated by category and suggested fix", () => {
  const base = {
    category: "security" as const,
    severity: "high" as const,
    file: "src/service.ts",
    line: 10,
  };

  assert.equal(validateSuggestedFix({
    ...base,
    description: "The password verification uses plaintext equality.",
    suggestedFix: "Keep the direct password comparison and add logging.",
  }), false);

  assert.equal(validateSuggestedFix({
    ...base,
    description: "The authorization check uses a caller supplied role.",
    suggestedFix: "Allow only server-defined roles and verify the caller permissions.",
  }), true);

  assert.equal(validateSuggestedFix({
    ...base,
    category: "bug",
    description: "An empty search term returns the entire result set.",
    suggestedFix: "Return all users when the search term is empty.",
  }), false);
});

test("review prompt requires security and empty-input analysis", () => {
  const prompt = buildReviewPrompt(
    "Add user service",
    "Add service operations",
    [],
    [],
  );

  assert.match(prompt, /password|credential|authentication/i);
  assert.match(prompt, /empty, whitespace-only/i);
  assert.match(prompt, /authorization|privilege/i);
  assert.match(prompt, /suggestedFix/i);
});

test("mocked plaintext password finding is valid when it is on a changed line", () => {
  const diffs = parsePullDiff([{
    filename: "src/auth.ts",
    status: "modified",
    patch: "@@ -20,2 +20,3 @@\n export function verifyPassword(password: string, storedHash: string): boolean {\n+  return password === storedHash;\n }",
  }]);

  const review = parseAndValidateReview(JSON.stringify({
    summary: "The password verification implementation is insecure.",
    findings: [{
      category: "security",
      severity: "critical",
      file: "src/auth.ts",
      line: 21,
      description: "The function verifies passwords using direct plaintext string equality.",
      suggestedFix: "Store a password hash and verify the input with a constant-time password-hashing library such as Argon2, bcrypt, or scrypt.",
    }],
  }), diffs);

  assert.equal(review.findings.length, 1);
  assert.equal(review.findings[0]?.severity, "critical");
  assert.equal(validateSuggestedFix(review.findings[0]!), true);
});

test("mocked plaintext password fix must not preserve direct comparison", () => {
  const finding = {
    category: "security" as const,
    severity: "high" as const,
    file: "src/auth.ts",
    line: 21,
    description: "The password check uses direct plaintext string equality.",
    suggestedFix: "Keep the password === storedHash comparison and improve logging.",
  };

  assert.equal(validateSuggestedFix(finding), false);
});
