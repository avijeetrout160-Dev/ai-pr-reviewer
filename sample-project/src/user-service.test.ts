import test from "node:test";
import assert from "node:assert/strict";
import {
  createUser,
  findUsersByName,
  formatUserName,
  grantAdminAccess,
  type UserInput,
} from "./user-service.js";

test("formatUserName reports unknown for blank names", () => {
  assert.equal(formatUserName({ id: "1", name: "  ", role: "member" }), "Unknown");
});

test("createUser normalizes email addresses", () => {
  const user = createUser({
    id: "2",
    name: " Ada ",
    email: " ADA@Example.COM ",
    role: "member",
  });

  assert.equal(user.name, "Ada");
  assert.equal(user.email, "ada@example.com");
});

test("findUsersByName supports partial case-insensitive matches", () => {
  const users: UserInput[] = [
    { id: "1", name: "Ada Lovelace", role: "member" },
    { id: "2", name: "Grace Hopper", role: "admin" },
  ];

  assert.deepEqual(findUsersByName(users, "ADA"), [users[0]]);
});

test("grantAdminAccess filters by the supplied role", () => {
  const users: UserInput[] = [
    { id: "1", name: "Ada", role: "member" },
    { id: "2", name: "Grace", role: "admin" },
  ];

  assert.deepEqual(grantAdminAccess(users, "admin"), [users[1]]);
});
