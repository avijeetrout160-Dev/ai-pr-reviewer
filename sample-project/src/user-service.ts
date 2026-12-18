export interface UserInput {
  id: string;
  name: string;
  role: "admin" | "member";
}

export function formatUserName(user: UserInput): string {
  const name = user.name.trim();
  return name.length > 0 ? name : "Unknown";
}
