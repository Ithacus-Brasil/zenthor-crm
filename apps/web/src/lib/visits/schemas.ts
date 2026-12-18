import { z } from 'zod';

const dayKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Selecione uma data válida.')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return (
      !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
    );
  }, 'Selecione uma data válida.');

const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Selecione um horário válido.');
const uuidSchema = z.string().uuid('Selecione um contato válido.');

const visitFields = {
  date: dayKeySchema,
  durationMin: z.union([
    z.literal(30),
    z.literal(45),
    z.literal(60),
    z.literal(90),
    z.literal(120),
  ]),
  notes: z.string().max(2000, 'As observações devem ter até 2.000 caracteres.'),
  productId: z.string().uuid().nullable(),
  sellerId: z.string().uuid('Selecione um vendedor válido.'),
  sendReminderM6: z.boolean(),
  time: timeSchema,
};

export const scheduleVisitSchema = z.object({
  ...visitFields,
  contactId: uuidSchema,
});

export const rescheduleVisitSchema = z.object({
  date: dayKeySchema,
  sellerId: z.string().uuid('Selecione um vendedor válido.'),
  sendReminderM6: z.boolean(),
  time: timeSchema,
  visitId: uuidSchema,
});

export const visitIdSchema = z.object({ visitId: uuidSchema });

export const cancelVisitSchema = z.object({
  reason: z.string().max(500, 'O motivo deve ter até 500 caracteres.'),
  visitId: uuidSchema,
});
