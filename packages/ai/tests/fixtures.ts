import { vi } from 'vitest';
import type {
  AgentConfig,
  AiSettingsRow,
  ReplySlots,
  ContactSnapshot,
  HistoryMessage,
  InventoryItem,
} from '../src/config-snapshot.js';
import type { AiGuardState } from '../src/guard.js';
import type { CallContext } from '../src/guarded-llm.js';
import type { ChatResult } from '../src/provider.js';
import type { AgentEnvironment } from '../src/tools.js';

export const TEST_NOW = new Date('2026-12-15T15:30:00.000Z');

export const PRODUCT: InventoryItem = {
  brand: 'Zenthor',
  productId: 'product-ztx',
  label: 'Zenthor ZTX Pro',
  price: 12500,
  acceptsFinancing: false,
  specs: 'autonomia ~60 km · 1000 W · 45 km/h',
  colors: [
    { variantId: 'variant-red', color: 'Vermelha', quantity: 2 },
    { variantId: 'variant-blue', color: 'Azul', quantity: 0 },
  ],
};

export const EMPTY_CONTACT: ContactSnapshot = {
  name: null,
  city: null,
  modelInterest: null,
  inGoiania: null,
  purchaseType: null,
  paymentInterest: [],
  colorInterest: null,
  usage: null,
  dailyDistanceKm: null,
};

export const EMPTY_SLOTS: ReplySlots = {
  name: null,
  city: null,
  model_interest: null,
  color: null,
  in_goiania: null,
  purchase_type: null,
  payment_interest: [],
  usage: null,
  daily_distance_km: null,
};

export const ACTIVE_GUARD_STATE: AiGuardState = {
  aiEnabled: true,
  conversationAiPaused: false,
  assigneeKind: 'ai',
  inbox: 'sales',
  optOut: false,
  isDemo: false,
};

const defaultSettings: AiSettingsRow = {
  can_state_prices: false,
  emojis_enabled: false,
  enabled: true,
  handoff_message:
    'Vou te passar para {seller_name}, da nossa equipe de vendas. Já já falam com você por aqui!',
  handoff_notes: '',
  handoff_on_discount_request: true,
  handoff_on_human_request: true,
  handoff_on_price_question: true,
  handoff_on_qualified: true,
  handoff_on_visit_scheduled: true,
  id: 1,
  instructions: '',
  max_installments: 12,
  max_message_chars: 300,
  other_city_instructions: 'atenda pelo WhatsApp.',
  payment_condition:
    'Entrada e o restante parcelado no cartão de crédito. Não trabalhamos com financiamento.',
  payment_methods: ['credit_card', 'pix', 'cash', 'down_payment_card'],
  qualification_fields: [
    { key: 'name', enabled: true, required: true },
    { key: 'city', enabled: true, required: true },
    { key: 'model_interest', enabled: true, required: true },
    { key: 'payment_method', enabled: true, required: false },
    { key: 'purchase_timeframe', enabled: true, required: false },
    { key: 'usage', enabled: false, required: false },
  ],
  qualification_notes: '',
  tone_formality: 'casual',
  tone_notes: '',
  updated_at: '2026-12-14T12:00:00.000Z',
  updated_by: null,
  visit_cities: ['Goiânia'],
};

function openingHours(): AgentConfig['openingHours'] {
  return Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    closed: weekday === 0,
    opens_at: weekday === 0 ? null : '09:00:00',
    closes_at: weekday === 0 ? null : '18:00:00',
    updated_at: '2026-12-14T12:00:00.000Z',
  }));
}

export function makeConfig(
  overrides: Partial<AiSettingsRow> = {},
): AgentConfig {
  return {
    settings: { ...defaultSettings, ...overrides },
    rules: [
      {
        kind: 'never',
        text: 'Não invente informações.',
        enabled: true,
        systemKey: null,
      },
      {
        kind: 'never',
        text: 'ESTOQUE SYSTEM RULE',
        enabled: true,
        systemKey: 'stock_only',
      },
      {
        kind: 'conduct',
        text: 'Pergunte uma coisa de cada vez.',
        enabled: true,
        systemKey: null,
      },
      {
        kind: 'conduct',
        text: 'Regra do sistema.',
        enabled: true,
        systemKey: 'system_rule',
      },
    ],
    faqs: [
      {
        question: 'Tem garantia?',
        answer: 'A garantia é de 12 meses.',
        enabled: true,
      },
      { question: 'Pergunta vazia', answer: '   ', enabled: true },
      { question: 'Desativada', answer: 'Resposta', enabled: false },
    ],
    store: {
      name: 'Zenthor EV',
      address: 'Rua das Scooters, 10',
      mapLink: 'https://maps.example.test/loja',
      phone: '(62) 3000-0000',
    },
    openingHours: openingHours(),
    upcomingHolidays: [
      { date: '2026-12-25', label: 'Natal' },
      { date: '2027-04-21', label: 'Tiradentes' },
    ],
    sellerFirstNames: [],
  };
}

export function makeContact(
  overrides: Partial<ContactSnapshot> = {},
): ContactSnapshot {
  return { ...EMPTY_CONTACT, ...overrides };
}

export function makeContext<Purpose extends CallContext['purpose'] = 'reply'>(
  overrides: Omit<Partial<CallContext>, 'purpose'> & {
    purpose?: Purpose;
  } = {},
): Omit<CallContext, 'purpose'> & { purpose: Purpose } {
  const { purpose, ...other } = overrides;
  return {
    purpose: (purpose ?? 'reply') as Purpose,
    mode: 'live',
    conversationId: 'conversation-1',
    aiTurnId: null,
    userId: null,
    loadGuardState: async () => ACTIVE_GUARD_STATE,
    ...other,
  } as Omit<CallContext, 'purpose'> & { purpose: Purpose };
}

export function makeEnvironment(
  inventory: InventoryItem[] = [PRODUCT],
  updatedContact: ContactSnapshot = makeContact(),
): AgentEnvironment {
  return {
    getInventory: vi.fn(async () => structuredClone(inventory)),
    sendProductPhotos: vi.fn(async () => ({ sent: 1 })),
    recordLineup: vi.fn(),
    updateContact: vi.fn(async () => updatedContact),
    scheduleVisit: vi.fn(async ({ startsAt }) => ({
      visitId: 'visit-1',
      startsAt,
    })),
  };
}

export function makeHistoryMessage(
  overrides: Partial<HistoryMessage> = {},
): HistoryMessage {
  return {
    direction: 'in',
    senderKind: 'contact',
    type: 'text',
    body: 'Olá',
    caption: null,
    transcript: null,
    imageUrl: null,
    createdAt: '2026-12-15T15:00:00.000Z',
    ...overrides,
  };
}

export function chatResult(
  content: string | null,
  toolCalls: ChatResult['toolCalls'] = [],
  model = 'gpt-4.1-mini',
  addDefaultSlots = true,
): ChatResult {
  if (addDefaultSlots && content !== null) {
    try {
      const value: unknown = JSON.parse(content);
      if (
        typeof value === 'object' &&
        value !== null &&
        'messages' in value &&
        'notes' in value &&
        !('slots' in value)
      ) {
        content = JSON.stringify({ ...value, slots: EMPTY_SLOTS });
      }
    } catch {}
  }

  return {
    content,
    toolCalls,
    usage: { inputTokens: 100, cachedInputTokens: 0, outputTokens: 30 },
    model,
    latencyMs: 15,
  };
}
