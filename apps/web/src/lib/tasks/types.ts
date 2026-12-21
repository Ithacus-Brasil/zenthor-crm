import type { ConversationPickerSendItem } from '@/lib/inventory/gallery';

export type TaskSendDraft = {
  attachments: ConversationPickerSendItem[];
  id: string;
  title: string;
  contactId: string;
  body: string;
  optedOut: boolean;
};
