import type { AgendaVisit } from '@/lib/agenda/page-data';

export type VisitContactOption = {
  assigneeName?: string | null;
  assigneeUserId: string | null;
  id: string;
  modelInterestId: string | null;
  name: string | null;
  phone: string | null;
};

export type VisitDialogMode = 'create' | 'reschedule';

export type VisitDialogState = {
  date?: string;
  mode: VisitDialogMode;
  time?: string;
  visit?: AgendaVisit;
};
