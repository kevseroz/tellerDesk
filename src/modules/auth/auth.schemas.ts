import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1).max(254),
  // No rules on the content here: this checks a password, it doesn't create one.
  // The upper limit stops someone from making the server hash a huge string.
  password: z.string().min(1).max(200),
});

export type LoginInput = z.infer<typeof loginSchema>;
