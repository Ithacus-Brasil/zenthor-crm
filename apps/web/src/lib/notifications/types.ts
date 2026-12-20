import { z } from 'zod';
import type { Tables } from '@zenthor/db';

export const notificationTypeSchema = z.enum([
  'handoff',
  'handoff_unassigned',
  'handoff_no_reply',
  'workshop',
  'back_in_stock',
  'whatsapp_down',
  'worker_down',
  'task_due',
  'visit_today',
  'ai_budget',
]);

export type NotificationType = z.infer<typeof notificationTypeSchema>;

export const notificationItemSchema = z.object({
  id: z.string().uuid(),
  type: notificationTypeSchema,
  title: z.string(),
  body: z.string(),
  link: z.string().nullable(),
  created_at: z.string(),
  read_at: z.string().nullable(),
});

export type NotificationItem = Pick<
  Tables<'notifications'>,
  'id' | 'title' | 'body' | 'link' | 'created_at' | 'read_at'
> & { type: NotificationType };

export function parseNotificationItem(value: unknown): NotificationItem | null {
  const result = notificationItemSchema.safeParse(value);
  return result.success ? result.data : null;
}
