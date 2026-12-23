import test from "node:test";
import assert from "node:assert/strict";
import { formatTotal, getOrderPage, totalForCustomer, type Order } from "./order-pagination.js";

const make = (id: string, customerId = "c1", totalCents = 100): Order => ({
  id,
  customerId,
  totalCents,
  createdAt: "2026-01-01T00:00:00Z",
});

test("first page returns the first limit orders and a cursor", () => {
  const orders = [make("1"), make("2"), make("3")];
  const page = getOrderPage(orders, null, 2);
  assert.deepEqual(page.items.map((o) => o.id), ["1", "2"]);
  assert.equal(page.nextCursor, "2");
});

test("last page has no cursor", () => {
  const orders = [make("1"), make("2")];
  const page = getOrderPage(orders, null, 5);
  assert.equal(page.nextCursor, null);
});

test("rejects invalid limit", () => {
  assert.throws(() => getOrderPage([], null, 0));
  assert.throws(() => getOrderPage([], null, 101));
});

test("totalForCustomer sums only that customer", () => {
  const orders = [make("1", "c1", 150), make("2", "c2", 999), make("3", "c1", 50)];
  assert.equal(totalForCustomer(orders, "c1"), 200);
});

test("formatTotal renders cents with two decimals", () => {
  assert.equal(formatTotal(1234), "12.34");
  assert.equal(formatTotal(5), "0.05");
});
