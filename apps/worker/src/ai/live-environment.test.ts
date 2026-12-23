import type { Pool, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import type { InventoryItem } from '@zenthor/ai';
import { createLiveEnvironment } from './live-environment.js';

const productId = '00000000-0000-4000-8000-000000000001';
const variantId = '00000000-0000-4000-8000-000000000002';

const inventory: InventoryItem[] = [
  {
    brand: 'Zenthor',
    productId,
    label: 'Zenthor ZTX',
    price: 12500,
    acceptsFinancing: false,
    specs: '',
    chargeCostBrl: null,
    colors: [{ variantId, color: 'Branca', quantity: 1 }],
  },
];

const options = {
  conversationId: '00000000-0000-4000-8000-000000000003',
  channelId: '00000000-0000-4000-8000-000000000004',
  contactId: '00000000-0000-4000-8000-000000000005',
  inventory,
  contact: {
    status: 'lead' as const,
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
  },
  nextToolClientId: (() => {
    let sequence = 0;
    return () =>
      `00000000-0000-4000-8000-${String(++sequence).padStart(12, '0')}`;
  })(),
  checkGuard: async () => true,
};

function fakePool({
  poolQuery = vi.fn(async () => ({ rows: [] })),
  clientQuery = vi.fn(async () => ({ rows: [] })),
}: {
  poolQuery?: ReturnType<typeof vi.fn>;
  clientQuery?: ReturnType<typeof vi.fn>;
} = {}) {
  const client = {
    query: clientQuery,
    release: vi.fn(),
  } as unknown as PoolClient;
  const pool = {
    query: poolQuery,
    connect: vi.fn().mockResolvedValue(client),
  } as unknown as Pool;
  return { pool, client, poolQuery, clientQuery };
}

describe('createLiveEnvironment', () => {
  it('queues selected product photos in variant-first order and marks the visible send', async () => {
    const events: string[] = [];
    const { pool, poolQuery, clientQuery } = fakePool({
      poolQuery: vi.fn(async () => ({
        rows: [{ id: 'variant-photo' }, { id: 'product-photo' }],
      })),
      clientQuery: vi.fn(async (text: string) => {
        if (text === 'commit') events.push('commit');
        return { rows: [] };
      }),
    });
    const environment = createLiveEnvironment({
      ...options,
      pool,
      onCustomerVisibleSend: () => events.push('visible'),
    });

    await expect(
      environment.sendProductPhotos({
        productId,
        variantId,
        max: 5,
        caption: 'Esse é o Zenthor ZTX.',
      }),
    ).resolves.toEqual({ sent: 2 });

    expect(poolQuery).toHaveBeenCalledWith(
      expect.stringContaining('order by'),
      [productId, variantId, 5],
    );
    const query = String(poolQuery.mock.calls[0]?.[0]);
    const normalizedQuery = query.replace(/\s+/gu, ' ');
    const explicitVariantOrder =
      'case when media.variant_id = $2::uuid then 0 else 1 end';
    const availableMediaOrder =
      'case when media.variant_id is null or variant.quantity > 0 then 0 else 1 end';
    expect(normalizedQuery).toContain(explicitVariantOrder);
    expect(normalizedQuery).toContain(availableMediaOrder);
    expect(normalizedQuery.indexOf(availableMediaOrder)).toBeGreaterThan(
      normalizedQuery.indexOf(explicitVariantOrder),
    );
    const inserts = clientQuery.mock.calls.filter(([text]) =>
      String(text).includes('insert into public.messages'),
    );
    expect(inserts).toHaveLength(2);
    expect(inserts[0]?.[1]).toMatchObject([
      options.conversationId,
      options.channelId,
      'Esse é o Zenthor ZTX.',
      'variant-photo',
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    ]);
    expect(inserts[1]?.[1]).toMatchObject([
      options.conversationId,
      options.channelId,
      null,
      'product-photo',
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    ]);
    expect(events).toEqual(['commit', 'visible']);
  });

  it('queues the intro before photos in the same transaction', async () => {
    const events: string[] = [];
    const { pool, clientQuery } = fakePool({
      poolQuery: vi.fn(async () => ({
        rows: [{ id: 'variant-photo' }, { id: 'product-photo' }],
      })),
      clientQuery: vi.fn(async (text: string) => {
        if (text === 'begin') events.push('begin');
        else if (text === 'commit') events.push('commit');
        else if (String(text).includes('insert into public.messages')) {
          events.push(String(text).includes("'text'") ? 'intro' : 'photo');
        }
        return { rows: [] };
      }),
    });
    const environment = createLiveEnvironment({
      ...options,
      pool,
      onCustomerVisibleSend: () => events.push('visible'),
    });
    const intro = 'Trabalhamos atualmente com 1 modelo.';

    await expect(
      environment.sendProductPhotos({
        productId,
        variantId,
        max: 5,
        caption: 'Esse é o Zenthor ZTX.',
        intro,
      }),
    ).resolves.toEqual({ sent: 2 });

    const inserts = clientQuery.mock.calls.filter(([text]) =>
      String(text).includes('insert into public.messages'),
    );
    expect(inserts).toHaveLength(3);
    expect(String(inserts[0]?.[0]).replace(/\s+/gu, ' ')).toContain(
      "'out', 'ai', 'text', 'queued', $3, $4",
    );
    expect(inserts[0]?.[1]).toEqual([
      options.conversationId,
      options.channelId,
      intro,
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    ]);
    expect(events).toEqual([
      'begin',
      'intro',
      'photo',
      'photo',
      'commit',
      'visible',
    ]);
  });

  it('does not queue an intro when no photos are available', async () => {
    const { pool, clientQuery } = fakePool({
      poolQuery: vi.fn(async () => ({ rows: [] })),
    });
    const environment = createLiveEnvironment({ ...options, pool });

    await expect(
      environment.sendProductPhotos({
        productId,
        variantId,
        max: 5,
        caption: null,
        intro: 'Trabalhamos atualmente com 1 modelo.',
      }),
    ).resolves.toEqual({ error: 'no_photos' });

    expect(pool.connect).not.toHaveBeenCalled();
    expect(clientQuery).not.toHaveBeenCalled();
  });

  it('still sends media when only sold-out variant photos exist', async () => {
    const { pool, poolQuery, clientQuery } = fakePool({
      poolQuery: vi.fn(async () => ({
        rows: [{ id: 'sold-out-photo' }],
      })),
    });
    const environment = createLiveEnvironment({ ...options, pool });

    await expect(
      environment.sendProductPhotos({
        productId,
        variantId: null,
        max: 5,
        caption: null,
      }),
    ).resolves.toEqual({ sent: 1 });

    const query = String(poolQuery.mock.calls[0]?.[0]);
    const whereClause = query.split(/where/iu)[1]?.split(/order by/iu)[0] ?? '';
    expect(whereClause).not.toMatch(/variant\.quantity/iu);
    const inserts = clientQuery.mock.calls.filter(([text]) =>
      String(text).includes('insert into public.messages'),
    );
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.[1]).toMatchObject([
      options.conversationId,
      options.channelId,
      null,
      'sold-out-photo',
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    ]);
  });

  it('updates every slot in an AI-attributed transaction', async () => {
    const { pool, clientQuery } = fakePool({
      clientQuery: vi.fn(async (text: string) =>
        text.includes('update public.contacts')
          ? {
              rows: [
                {
                  status: 'lead',
                  name: 'Ana',
                  name_from_whatsapp: false,
                  city: 'Goiânia',
                  model_interest_id: productId,
                  in_goiania: true,
                  purchase_type: 'resale',
                  payment_interest: ['pix', 'credit_card'],
                  color_interest: 'Azul petróleo',
                  usage: 'work',
                  daily_distance_km: 24,
                },
              ],
            }
          : { rows: [] },
      ),
    });
    const environment = createLiveEnvironment({
      ...options,
      contact: {
        ...options.contact,
        name: 'Ana',
        nameFromProfile: true,
      },
      pool,
    });

    await expect(
      environment.updateContact({
        name: 'Ana',
        city: 'Goiânia',
        modelInterestProductId: productId,
        inGoiania: true,
        purchaseType: 'resale',
        paymentInterest: ['pix', 'credit_card'],
        colorInterest: 'Azul petróleo',
        usage: 'work',
        dailyDistanceKm: 24,
      }),
    ).resolves.toEqual({
      status: 'lead',
      name: 'Ana',
      nameFromProfile: false,
      city: 'Goiânia',
      modelInterest: { productId, label: 'Zenthor ZTX' },
      inGoiania: true,
      purchaseType: 'resale',
      paymentInterest: ['pix', 'credit_card'],
      colorInterest: 'Azul petróleo',
      usage: 'work',
      dailyDistanceKm: 24,
    });
    expect(clientQuery).toHaveBeenCalledWith(
      "select pg_catalog.set_config('app.actor_kind', 'ai', true)",
    );
    expect(clientQuery.mock.calls.map(([text]) => text)).toEqual([
      'begin',
      "select pg_catalog.set_config('app.actor_kind', 'ai', true)",
      expect.stringContaining('update public.contacts'),
      'commit',
    ]);
    expect(String(clientQuery.mock.calls[2]?.[0])).toContain(
      'payment_interest = coalesce($7, payment_interest)',
    );
    expect(String(clientQuery.mock.calls[2]?.[0])).toContain(
      'when $11::boolean then false',
    );
    expect(String(clientQuery.mock.calls[2]?.[0])).toContain(
      'and anonymized_at is null',
    );
    expect(clientQuery.mock.calls[2]?.[1]).toEqual([
      options.contactId,
      'Ana',
      'Goiânia',
      productId,
      true,
      'resale',
      ['pix', 'credit_card'],
      'Azul petróleo',
      'work',
      24,
      true,
    ]);
  });

  it('returns contact_unavailable and rolls back when no contact is updated', async () => {
    const events: string[] = [];
    const { pool, client } = fakePool({
      clientQuery: vi.fn(async (text: string) => {
        events.push(text);
        return { rows: [] };
      }),
    });
    const environment = createLiveEnvironment({ ...options, pool });

    await expect(environment.updateContact({ name: 'Ana' })).resolves.toEqual({
      error: 'contact_unavailable',
    });

    expect(events).toContain('rollback');
    expect(events).not.toContain('commit');
    expect(client.release).toHaveBeenCalledOnce();
  });

  it('maps SQLSTATE 22023 visit errors to tool errors', async () => {
    const visitError = Object.assign(new Error('other_city'), {
      code: '22023',
    });
    const { pool, poolQuery } = fakePool({
      poolQuery: vi.fn().mockRejectedValue(visitError),
    });
    const environment = createLiveEnvironment({ ...options, pool });

    await expect(
      environment.scheduleVisit({
        startsAt: '2026-12-15T10:00:00-03:00',
        productId,
      }),
    ).resolves.toEqual({ error: 'other_city' });
    expect(poolQuery).toHaveBeenCalledWith(
      expect.stringContaining('public.ai_schedule_visit'),
      [options.contactId, '2026-12-15T10:00:00-03:00', productId],
    );
  });
});
