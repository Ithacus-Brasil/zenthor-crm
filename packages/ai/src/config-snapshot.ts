import type { Tables } from '@zenthor/db';

export type AiSettingsRow = Tables<'ai_settings'>;
export type OpeningHoursRow = Tables<'opening_hours'>;

export type AgentConfig = {
  settings: AiSettingsRow;
  rules: {
    kind: 'never' | 'conduct';
    text: string;
    enabled: boolean;
    systemKey: string | null;
  }[];
  faqs: { question: string; answer: string; enabled: boolean }[];
  store: {
    name: string;
    address: string | null;
    mapLink: string | null;
    phone: string | null;
  };
  openingHours: OpeningHoursRow[];
  upcomingHolidays: { date: string; label: string }[];
};

export type InventoryItem = {
  productId: string;
  label: string;
  price: number | null;
  specs: string;
  colors: { variantId: string; color: string; quantity: number }[];
};

export type ContactSnapshot = {
  name: string | null;
  city: string | null;
  modelInterest: { productId: string; label: string } | null;
};

export type HistoryMessage = {
  direction: 'in' | 'out';
  senderKind: 'contact' | 'user' | 'ai' | 'automation' | 'system';
  type: string;
  body: string | null;
  caption: string | null;
  transcript: string | null;
  imageUrl: string | null;
  createdAt: string;
};
