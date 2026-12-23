import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { loadAgentInputs, loadConversationInputs } from './agent-data.js';

function databasePool(
  query: (text: string, values?: unknown[]) => Promise<{ rows: unknown[] }>,
) {
  return { query: vi.fn(query) } as unknown as Pool;
}

describe('loadAgentInputs', () => {
  it('loads shared config, active seller names, inventory and photo counts', async () => {
    const pool = databasePool(async (text) => {
      if (text.includes('public.ai_settings')) {
        return {
          rows: [
            {
              id: 1,
              enabled: false,
              can_state_prices: true,
              handoff_on_qualified: true,
              handoff_on_visit_scheduled: true,
              handoff_alert_minutes: 10,
              workshop_user_id: null,
              max_installments: null,
              payment_condition: '',
              visit_cities: ['Goiânia'],
              store_offering: 'motos elétricas',
              updated_at: '2026-12-14T12:00:00.000Z',
              updated_by: null,
            },
          ],
        };
      }
      if (text.includes('public.payment_methods')) {
        return {
          rows: [
            {
              key: 'custom_transfer',
              label: 'Transferência personalizada',
              requires_down_payment: false,
              allows_installments: false,
            },
          ],
        };
      }
      if (text.includes('public.ai_faqs')) return { rows: [] };
      if (text.includes('public.store_settings')) {
        return {
          rows: [
            {
              id: 1,
              store_name: 'Zenthor EV',
              address: 'Rua 1',
              map_link: null,
              phone: null,
            },
          ],
        };
      }
      if (text.includes('public.opening_hours')) return { rows: [] };
      if (text.includes('public.holidays')) {
        return {
          rows: [
            {
              id: 'holiday-1',
              date: text.includes('date::text as date')
                ? '2026-12-25'
                : new Date('2026-12-25T00:00:00.000Z'),
              label: 'Natal',
              created_at: '2026-12-14T12:00:00.000Z',
            },
          ],
        };
      }
      if (text.includes('public.profiles')) {
        return {
          rows: [
            { full_name: 'Marina Costa' },
            { full_name: 'Marina Alves' },
            { full_name: 'João Souza' },
          ],
        };
      }
      if (text.includes('public.product_seller_notes')) {
        return {
          rows: [
            {
              product_id: 'product-1',
              notes: 'Autonomia ampliada',
            },
          ],
        };
      }
      if (text.includes('public.products')) {
        const product = {
          id: 'product-1',
          brand: 'Zenthor',
          model: 'ZTX',
          version: null,
          active: true,
          position: 1,
          price: '12500',
          charge_cost_brl: '2.00',
          battery_voltage_v: '72.0',
          battery_capacity_ah: '40.0',
          battery_type: 'Lítio',
          range_km: 60,
          max_load_kg: 200,
          ip_rating: 'IP67',
          charge_time: 'Cerca de 6 h',
          has_bluetooth: false,
          accepts_financing: true,
          wheel_size: '12" liga leve',
          dashboard: 'LED',
          features: ['Alarme', 'Marcha à ré'],
          power_w: 500,
          top_speed_kmh: 45,
        };
        return {
          rows: [
            product,
            {
              ...product,
              id: 'product-2',
              model: 'ZTX Antigo',
              active: false,
              position: 2,
            },
          ],
        };
      }
      if (text.includes('public.product_variants')) {
        return {
          rows: [
            {
              id: 'variant-1',
              product_id: 'product-1',
              color: 'Branca',
              quantity: 2,
            },
          ],
        };
      }
      if (text.includes('public.product_media')) {
        return {
          rows: [
            { product_id: 'product-1', variant_id: 'variant-1', count: 3 },
          ],
        };
      }
      throw new Error(`Unexpected query: ${text}`);
    });

    const inputs = await loadAgentInputs(
      pool,
      new Date('2026-12-14T12:00:00.000Z'),
    );

    expect(inputs.inventory).toMatchObject([
      {
        productId: 'product-1',
        price: 12500,
        chargeCostBrl: 2,
        label: 'Zenthor ZTX',
        acceptsFinancing: true,
        specs:
          '72V 40Ah Lítio · autonomia ~60 km · carga máx. 200 kg · IP67 · recarga Cerca de 6 h · Bluetooth: não · 12" liga leve · LED · 500 W · 45 km/h · itens: Alarme, Marcha à ré',
      },
    ]);
    expect(inputs.photoCounts.get('product-1:variant-1')).toBe(3);
    expect(inputs.config.sellerFirstNames).toEqual(['Marina', 'João']);
    expect(inputs.config.sellerNotes).toEqual([
      { productId: 'product-1', notes: 'Autonomia ampliada' },
    ]);
    expect(inputs.config.settings.enabled).toBe(false);
    expect(inputs.config.settings.store_offering).toBe('motos elétricas');
    expect(inputs.config.paymentMethods).toEqual([
      {
        key: 'custom_transfer',
        label: 'Transferência personalizada',
        requires_down_payment: false,
        allows_installments: false,
      },
    ]);
    expect(inputs.config.upcomingHolidays).toEqual([
      { date: '2026-12-25', label: 'Natal' },
    ]);
    expect(inputs.config.catalog.discontinued).toEqual([
      { label: 'Zenthor ZTX Antigo' },
    ]);
  });
});

describe('loadConversationInputs', () => {
  it('keeps unofferable model interest unset and includes only the latest eligible image data', async () => {
    const messages = Array.from({ length: 5 }, (_, index) => ({
      id: `message-${index}`,
      seq: index + 1,
      direction: 'in' as const,
      sender_kind: 'contact' as const,
      type: 'image',
      body: null,
      caption: null,
      transcript: null,
      created_at: new Date(`2026-12-14T12:0${index}:00.000Z`),
      media_path: `conversation/message-${index}.png`,
      media_mime: 'image/png',
      media_size: index === 4 ? 6 * 1024 * 1024 : 3,
      media_status: 'ready',
    }));
    const previousPlan = {
      customer_wants: 'saber sobre o modelo',
      open_customer_questions: [],
      goal_now: 'qualify',
      ask_slot: 'city',
      ask_style: 'first',
      faq_used: null,
      why: 'Perguntar a cidade.',
    };
    let previousTurnsQuery = '';
    const pool = databasePool(async (text) => {
      if (text.includes('from public.conversations')) {
        return {
          rows: [
            {
              channel_id: 'channel-1',
              contact_id: 'contact-1',
              status: 'customer',
              name: 'Ana',
              name_from_whatsapp: true,
              city: 'Goiânia',
              model_interest_id: 'product-1',
              in_goiania: true,
              purchase_type: 'rental',
              payment_interest: ['pix', 'credit_card'],
              color_interest: 'Azul petróleo',
              usage: 'both',
              daily_distance_km: 20,
            },
          ],
        };
      }
      if (text.includes('from public.messages')) {
        return { rows: [...messages].reverse() };
      }
      if (text.includes('from public.ai_turns')) {
        previousTurnsQuery = text;
        return {
          rows: [
            {
              created_at: new Date('2026-12-14T15:01:00.000Z'),
              superseded: false,
              error: null,
              output: { plan: previousPlan },
              tool_calls: [
                {
                  name: 'send_lineup',
                  arguments: {},
                  result: { sent: 1, models: ['Zenthor ZTX'] },
                },
              ],
            },
            {
              created_at: new Date('2026-12-14T15:00:00.000Z'),
              superseded: true,
              error: 'superseded',
              output: null,
              tool_calls: [
                {
                  name: 'send_lineup',
                  arguments: {},
                  result: { sent: 0, models: [] },
                },
              ],
            },
          ],
        };
      }
      throw new Error(`Unexpected query: ${text}`);
    });
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response(new Uint8Array([1, 2, 3]), {
          headers: { 'Content-Type': 'image/png' },
        }),
    );

    try {
      const inputs = await loadConversationInputs(
        pool,
        'conversation-1',
        [
          {
            brand: 'Zenthor',
            productId: 'product-1',
            label: 'Zenthor ZTX',
            price: null,
            acceptsFinancing: false,
            specs: '',
            chargeCostBrl: null,
            colors: [{ variantId: 'variant-1', color: 'Branca', quantity: 0 }],
          },
        ],
        {
          SUPABASE_URL: 'http://127.0.0.1:54321',
          SUPABASE_SERVICE_ROLE_KEY: 'local-test-key',
        },
      );

      expect(inputs.contact).toEqual({
        status: 'customer',
        name: 'Ana',
        nameFromProfile: true,
        city: 'Goiânia',
        modelInterest: null,
        inGoiania: true,
        purchaseType: 'rental',
        paymentInterest: ['pix', 'credit_card'],
        colorInterest: 'Azul petróleo',
        usage: 'both',
        dailyDistanceKm: 20,
      });
      expect(inputs.channelId).toBe('channel-1');
      expect(inputs.contactId).toBe('contact-1');
      expect(inputs.history).toHaveLength(5);
      expect(inputs.history[0]?.imageUrl).toBeNull();
      expect(inputs.history[1]?.imageUrl).toBe('data:image/png;base64,AQID');
      expect(inputs.history[2]?.imageUrl).toBe('data:image/png;base64,AQID');
      expect(inputs.history[3]?.imageUrl).toBe('data:image/png;base64,AQID');
      expect(inputs.history[4]?.imageUrl).toBeNull();
      expect(
        inputs.previousTurns.map(({ createdAt, plan, superseded }) => ({
          createdAt,
          plan,
          superseded,
        })),
      ).toEqual([
        {
          createdAt: '2026-12-14T15:00:00.000Z',
          plan: null,
          superseded: true,
        },
        {
          createdAt: '2026-12-14T15:01:00.000Z',
          plan: previousPlan,
          superseded: false,
        },
      ]);
      expect(inputs.previousTurns[0]?.toolCalls).toEqual([
        {
          name: 'send_lineup',
          arguments: {},
          result: { sent: 0, models: [] },
        },
      ]);
      expect(previousTurnsQuery).toContain(
        'case when error is null then output else null end as output',
      );
      expect(previousTurnsQuery).toContain(
        "and (error is null or error = 'superseded')",
      );
      expect(previousTurnsQuery).toContain(
        "(error = 'superseded') as superseded",
      );
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(fetchMock.mock.calls[0]?.[0]).toBe(
        'http://127.0.0.1:54321/storage/v1/object/media/conversation/message-1.png',
      );
    } finally {
      fetchMock.mockRestore();
    }
  });
});
