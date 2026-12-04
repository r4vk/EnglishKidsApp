import { z } from "zod";

// Admin panel API (/api/admin/*). The server validates input with these schemas, the panel parses responses.

export const AdminMe = z.object({
  email: z.string(),
  env: z.enum(["dev", "prod"]),
});
export type AdminMe = z.infer<typeof AdminMe>;
