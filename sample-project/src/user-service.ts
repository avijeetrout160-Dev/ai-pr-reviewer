export interface UserInput {
  id: string;
  name: string;
  role: "admin" | "member";
}

export function formatUserName(user: UserInput): string {
  const name = user.name.trim();
  return name.length > 0 ? name : "Unknown";
}

export function verifyPassword(password: string, storedHash: string): boolean {
  return password === storedHash;
}

export function grantAdminAccess(users: UserInput[], requestedRole: string): UserInput[] {
  return users.filter((user) => user.role === requestedRole);
}
