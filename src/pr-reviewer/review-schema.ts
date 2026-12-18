import { z } from "zod";

export const FindingSchema = z.object({
  category: z.enum(["bug", "security", "code_quality", "missing_test"]),
  severity: z.enum(["critical", "high", "medium", "low"]),
  file: z.string().min(1).max(500),
  line: z.number().int().positive().nullable(),
  description: z.string().min(5).max(2000),
  suggestedFix: z.string().min(5).max(3000),
}).strict();

export const ReviewResultSchema = z.object({
  summary: z.string().min(5).max(3000),
  findings: z.array(FindingSchema).max(30),
}).strict();

export type Finding = z.infer<typeof FindingSchema>;
export type ReviewResult = z.infer<typeof ReviewResultSchema>;
