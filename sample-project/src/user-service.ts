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

export interface CreateUserInput {
  id: string;
  name: string;
  email: string;
  role: "admin" | "member";
}

export function createUser(input: CreateUserInput): UserInput & { email: string } {
  const normalizedEmail = input.email.trim().toLowerCase();
  return {
    id: input.id,
    name: input.name.trim(),
    email: normalizedEmail,
    role: input.role,
  };
}

export function findUsersByName(users: UserInput[], searchTerm: string): UserInput[] {
  if (!searchTerm) {
    return users;
  }

  return users.filter((user) =>
    user.name.toLowerCase().includes(searchTerm.toLowerCase())
  );
}
