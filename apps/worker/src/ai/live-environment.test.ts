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
    colors: [{ variantId, color: 'Branca', quantity: 1 }],
  },
];

const options = {
  conversationId: '00000000-0000-4000-8000-000000000003',
  channelId: '00000000-0000-4000-8000-000000000004',
  contactId: '00000000-0000-4000-8000-000000000005',
  inventory,
  contact: {
    name: null,
    city: null,
    modelInterest: null,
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
      }),
    ).resolves.toEqual({ sent: 2 });

    expect(poolQuery).toHaveBeenCalledWith(
      expect.stringContaining('order by'),
      [productId, variantId, 5],
    );
    expect(poolQuery.mock.calls[0]?.[0]).toContain(
      'case when media.variant_id = $2::uuid then 0 else 1 end',
    );
    const inserts = clientQuery.mock.calls.filter(([text]) =>
      String(text).includes('insert into public.messages'),
    );
    expect(inserts).toHaveLength(2);
    expect(inserts[0]?.[1]).toMatchObject([
      options.conversationId,
      options.channelId,
      'variant-photo',
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    ]);
    expect(inserts[1]?.[1]?.[2]).toBe('product-photo');
    expect(events).toEqual(['commit', 'visible']);
  });

  it('uses the newest sendable catalog and maps video MIME to a video message', async () => {
    const { pool, poolQuery } = fakePool({
      poolQuery: vi
        .fn()
        .mockResolvedValueOnce({
          rows: [{ id: 'catalog-1', mime: 'video/mp4' }],
        })
        .mockResolvedValueOnce({ rows: [{ id: 'message-1' }] }),
    });
    const onCustomerVisibleSend = vi.fn();
    const environment = createLiveEnvironment({
      ...options,
      pool,
      onCustomerVisibleSend,
    });

    await expect(environment.sendCatalog()).resolves.toEqual({ sent: 1 });
    expect(poolQuery).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('insert into public.messages'),
      [
        options.conversationId,
        options.channelId,
        'video',
        'catalog-1',
        expect.stringMatching(/^[0-9a-f-]{36}$/),
      ],
    );
    expect(onCustomerVisibleSend).toHaveBeenCalledOnce();
  });

  it('updates the contact in an AI-attributed transaction', async () => {
    const { pool, clientQuery } = fakePool({
      clientQuery: vi.fn(async (text: string) =>
        text.includes('update public.contacts')
          ? {
              rows: [
                {
                  name: 'Ana',
                  city: 'Goiânia',
                  model_interest_id: productId,
                },
              ],
            }
          : { rows: [] },
      ),
    });
    const environment = createLiveEnvironment({ ...options, pool });

    await expect(
      environment.updateContact({
        name: 'Ana',
        city: 'Goiânia',
        modelInterestProductId: productId,
      }),
    ).resolves.toEqual({
      name: 'Ana',
      city: 'Goiânia',
      modelInterest: { productId, label: 'Zenthor ZTX' },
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
