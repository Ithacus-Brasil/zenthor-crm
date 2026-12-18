import { z } from 'zod';

const dateKey = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Selecione uma data válida.')
  .refine((value) => {
    const date = new Date(`${value}T12:00:00.000Z`);
    return (
      !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
    );
  }, 'Selecione uma data válida.');

const timeKey = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Selecione um horário válido.');

export const taskFormSchema = z.object({
  title: z.string().trim().min(1, 'Informe o título da tarefa.').max(120),
  type: z.enum(['call', 'whatsapp', 'visit', 'other']),
  contactId: z.string().uuid().nullable().optional(),
  assigneeId: z.string().uuid(),
  dueDate: dateKey,
  dueTime: timeKey,
  priority: z.enum(['low', 'normal', 'high']),
  suggestedMessage: z.string().max(2000).nullable(),
});

export const taskIdSchema = z.string().uuid();
export const taskStatusSchema = z.enum(['open', 'done']);

export type TaskFormValues = z.infer<typeof taskFormSchema>;
