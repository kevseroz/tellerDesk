import { z } from 'zod';
import { paginationQuerySchema } from '../../shared/pagination';

const fullName = z.string().trim().min(1).max(200);

// Trim and lowercase FIRST, then check the format. So " Ali@Mail.COM " is
// accepted and saved as "ali@mail.com". (z.email().trim() would check before trimming.)
const email = z.string().trim().toLowerCase().max(254).pipe(z.email());

// Digits and spaces, optional leading "+", e.g. "+90 532 123 45 67".
const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ]{7,20}$/, 'Invalid phone number');

export const customerIdParamsSchema = z.object({
  id: z.uuid(),
});

export const createCustomerSchema = z.object({
  fullName,
  email,
  phone: phone.optional(),
});

// Every field is optional (PATCH = change only what is sent), but at least one is needed.
// phone can be null to remove it.
export const updateCustomerSchema = z
  .object({ fullName, email, phone: phone.nullable() })
  .partial()
  .refine((body) => Object.keys(body).length > 0, {
    message: 'At least one field must be given',
  });

export const listCustomersQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
});

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;
export type ListCustomersQuery = z.infer<typeof listCustomersQuerySchema>;
