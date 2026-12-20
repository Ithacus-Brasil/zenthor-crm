import type { AgentConfig, InventoryItem, TurnResult } from '@zenthor/ai';
import type { Tables } from '@zenthor/db';

export const TEST_NOW = new Date('2026-12-14T12:00:00.000Z');
export const PRODUCT_ID = '00000000-0000-4000-8000-000000000001';
export const VARIANT_RED_ID = '00000000-0000-4000-8000-000000000002';
export const VARIANT_BLUE_ID = '00000000-0000-4000-8000-000000000003';

export function makeAgentConfig(
  settingsOverrides: Partial<Tables<'ai_settings'>> = {},
): AgentConfig {
  const settings = {
    can_state_prices: false,
    emojis_enabled: false,
    enabled: false,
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
    max_installments: null,
    max_message_chars: 160,
    other_city_instructions: '',
    payment_condition: '',
    payment_methods: [],
    qualification_fields: {},
    qualification_notes: '',
    tone_formality: 'informal',
    tone_notes: '',
    updated_at: '2026-12-14T12:00:00.000Z',
    updated_by: null,
    visit_cities: ['Goiânia'],
    ...settingsOverrides,
  } as Tables<'ai_settings'>;

  return {
    settings,
    rules: [],
    faqs: [],
    store: {
      name: 'Zenthor EV',
      address: 'Rua 1',
      mapLink: null,
      phone: null,
    },
    openingHours: Array.from({ length: 7 }, (_, weekday) => ({
      weekday,
      opens_at: '09:00:00',
      closes_at: '18:00:00',
      closed: false,
      updated_at: '2026-12-14T12:00:00.000Z',
    })),
    upcomingHolidays: [],
    sellerFirstNames: [],
  };
}

export function makeInventory(): InventoryItem[] {
  return [
    {
      brand: 'Zenthor',
      productId: PRODUCT_ID,
      label: 'Zenthor ZTX',
      price: 12500,
      acceptsFinancing: false,
      specs: 'autonomia ~60 km · 500 W · 45 km/h',
      colors: [
        { variantId: VARIANT_RED_ID, color: 'Vermelha', quantity: 2 },
        { variantId: VARIANT_BLUE_ID, color: 'Azul', quantity: 0 },
      ],
    },
  ];
}

export function makeTurnResult(
  overrides: Partial<TurnResult> = {},
): TurnResult {
  return {
    messages: [],
    notes: [],
    toolCalls: [],
    handoff: null,
    dropped: [],
    slots: null,
    contact: makeContact(),
    violations: [],
    usage: { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 },
    model: 'gpt-4.1-mini',
    latencyMs: 0,
    rounds: 1,
    error: null,
    systemPrompt: '',
    inputMessages: [],
    ...overrides,
  };
}

export function makeContact(
  overrides: Partial<TurnResult['contact']> = {},
): TurnResult['contact'] {
  return {
    name: null,
    city: null,
    modelInterest: null,
    inGoiania: null,
    purchaseType: null,
    paymentInterest: [],
    colorInterest: null,
    usage: null,
    dailyDistanceKm: null,
    ...overrides,
  };
}
