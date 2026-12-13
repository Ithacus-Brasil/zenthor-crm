import type { Tables } from '@zenthor/db';

export type NotificationItem = Pick<
  Tables<'notifications'>,
  'id' | 'type' | 'title' | 'body' | 'link' | 'created_at' | 'read_at'
>;
