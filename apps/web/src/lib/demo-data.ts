import { z } from 'zod';

const countSchema = z.number().int().nonnegative();

export const demoDataTableKeys = [
  'contacts',
  'conversations',
  'messages',
  'activities',
  'sales',
  'visits',
  'tasks',
  'scheduled_messages',
  'cadence_runs',
  'notifications',
  'ai_usage_events',
  'ai_turns',
] as const;

export const demoDataCountsSchema = z.object({
  total: countSchema,
  contacts: countSchema,
  conversations: countSchema,
  messages: countSchema,
  activities: countSchema,
  sales: countSchema,
  visits: countSchema,
  tasks: countSchema,
  scheduled_messages: countSchema,
  cadence_runs: countSchema,
  notifications: countSchema,
  ai_usage_events: countSchema,
  ai_turns: countSchema,
});

export type DemoDataCounts = z.infer<typeof demoDataCountsSchema>;

export function parseDemoDataCounts(value: unknown): DemoDataCounts | null {
  const result = demoDataCountsSchema.safeParse(value);
  return result.success ? result.data : null;
}
