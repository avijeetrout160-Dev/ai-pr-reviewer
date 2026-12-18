import test from "node:test";
import assert from "node:assert/strict";

const API_URL = "http://localhost:4000";
const REQUEST_TIMEOUT = 10000;

test("Backend health endpoint should return HTTP 200", async () => {
  const response = await fetch(`${API_URL}/api/health`, {
    method: "GET",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT),
  });

  assert.equal(response.status, 200);

  const body = await response.json();
  assert.ok(body);
});

test("Approval without plan ID should be rejected", async () => {
  const response = await fetch(`${API_URL}/api/approve`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT),
  });

  assert.ok(
    [400, 404, 422].includes(response.status),
    `Unexpected HTTP status: ${response.status}`
  );
});
