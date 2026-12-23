import type { AgentConfig, InventoryItem, TurnResult } from '@zenthor/ai';

export const TEST_NOW = new Date('2026-12-14T12:00:00.000Z');
export const PRODUCT_ID = '00000000-0000-4000-8000-000000000001';
export const VARIANT_RED_ID = '00000000-0000-4000-8000-000000000002';
export const VARIANT_BLUE_ID = '00000000-0000-4000-8000-000000000003';

export function makeAgentConfig(
  settingsOverrides: Partial<AgentConfig['settings']> = {},
): AgentConfig {
  const settings = {
    can_state_prices: false,
    enabled: false,
    handoff_notes: '',
    handoff_alert_minutes: 10,
    handoff_on_qualified: true,
    handoff_on_visit_scheduled: true,
    workshop_user_id: null,
    id: 1,
    max_installments: null,
    payment_condition: '',
    store_offering: 'motos elétricas',
    updated_at: '2026-12-14T12:00:00.000Z',
    updated_by: null,
    visit_cities: ['Goiânia'],
    ...settingsOverrides,
  } as AgentConfig['settings'];

  return {
    settings,
    paymentMethods: [
      {
        key: 'credit_card',
        label: 'Cartão de crédito',
        requires_down_payment: false,
        allows_installments: true,
      },
      {
        key: 'pix',
        label: 'Pix',
        requires_down_payment: false,
        allows_installments: false,
      },
      {
        key: 'cash',
        label: 'Dinheiro',
        requires_down_payment: false,
        allows_installments: false,
      },
      {
        key: 'down_payment_card',
        label: 'Entrada + cartão',
        requires_down_payment: true,
        allows_installments: true,
      },
    ],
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
    sellerNotes: [],
    catalog: { outOfStock: [], discontinued: [] },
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
      chargeCostBrl: null,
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
    plan: null,
    agentVersion: 'v1',
    toolCalls: [],
    handoff: null,
    qualificationComplete: false,
    handoffClosingMessageIndex: null,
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
    status: 'lead',
    name: null,
    nameFromProfile: false,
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
