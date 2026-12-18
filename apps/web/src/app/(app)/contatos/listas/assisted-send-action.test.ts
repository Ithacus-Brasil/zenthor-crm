import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prepareAssistedSendAction } from './actions';
import { ptBR } from '@/lib/i18n/pt-BR';

const ids = {
  list: '770e8400-e29b-41d4-a716-446655440000',
  first: '550e8400-e29b-41d4-a716-446655440001',
  optedOut: '550e8400-e29b-41d4-a716-446655440002',
  noConversation: '550e8400-e29b-41d4-a716-446655440003',
  last: '550e8400-e29b-41d4-a716-446655440004',
  demo: '550e8400-e29b-41d4-a716-446655440005',
  product: '880e8400-e29b-41d4-a716-446655440001',
};

const contacts = [
  {
    id: ids.first,
    name: 'Ana Costa',
    phone_e164: '+5511999990001',
    model_interest_id: ids.product,
    opt_out: false,
    is_demo: false,
  },
  {
    id: ids.optedOut,
    name: 'Bia Lima',
    phone_e164: '+5511999990002',
    model_interest_id: null,
    opt_out: true,
    is_demo: false,
  },
  {
    id: ids.noConversation,
    name: 'Caio Reis',
    phone_e164: '+5511999990003',
    model_interest_id: null,
    opt_out: false,
    is_demo: false,
  },
  {
    id: ids.last,
    name: 'Dani Alves',
    phone_e164: '+5511999990004',
    model_interest_id: null,
    opt_out: false,
    is_demo: false,
  },
  {
    id: ids.demo,
    name: 'João Demo',
    phone_e164: '+5562900000001',
    model_interest_id: ids.product,
    opt_out: false,
    is_demo: true,
  },
];

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  from: vi.fn(),
  getCurrentUser: vi.fn(),
  rpc: vi.fn(),
  listResult: { data: null as unknown, error: null as unknown },
  automationResult: { data: null as unknown, error: null as unknown },
  quickReplyResult: { data: null as unknown, error: null as unknown },
  contactPages: [] as Array<{ data: unknown[]; error: unknown }>,
  conversations: [] as unknown[],
  products: [] as unknown[],
}));

vi.mock('@/lib/auth/current-user', () => ({
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}));

function query(
  result: { data: unknown; error: unknown },
  rangeResult: (start: number) => { data: unknown[]; error: unknown } = () =>
    result as { data: unknown[]; error: unknown },
) {
  const request = {
    eq: vi.fn(() => request),
    in: vi.fn(() => request),
    maybeSingle: vi.fn(() => Promise.resolve(result)),
    order: vi.fn(() => request),
    range: vi.fn((start: number) => Promise.resolve(rangeResult(start))),
    select: vi.fn(() => request),
    then: (
      resolve: (value: typeof result) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  };
  return request;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listResult = {
    data: { id: ids.list, name: 'Perdidos por preço', filters: {} },
    error: null,
  };
  mocks.automationResult = { data: { template: 'Oi, {name}!' }, error: null };
  mocks.quickReplyResult = { data: { body: 'Olá, {name}!' }, error: null };
  mocks.contactPages = [{ data: contacts, error: null }];
  mocks.conversations = [
    {
      id: 'other-conversation',
      contact_id: ids.first,
      inbox: 'other',
      created_at: '2026-12-15T11:00:00.000Z',
    },
    {
      id: 'sales-conversation',
      contact_id: ids.first,
      inbox: 'sales',
      created_at: '2026-12-14T11:00:00.000Z',
    },
    {
      id: 'opted-out-conversation',
      contact_id: ids.optedOut,
      inbox: 'sales',
      created_at: '2026-12-15T11:00:00.000Z',
    },
    {
      id: 'last-conversation',
      contact_id: ids.last,
      inbox: 'sales',
      created_at: '2026-12-15T10:00:00.000Z',
    },
    {
      id: 'demo-conversation',
      contact_id: ids.demo,
      inbox: 'sales',
      created_at: '2026-12-15T09:00:00.000Z',
    },
  ];
  mocks.products = [
    {
      id: ids.product,
      brand: 'Zenthor',
      model: 'ZTX',
      version: 'Branca',
    },
  ];
  mocks.getCurrentUser.mockResolvedValue({ id: 'user-1' });
  mocks.from.mockImplementation((table: string) => {
    if (table === 'saved_lists') return query(mocks.listResult);
    if (table === 'automation_messages') return query(mocks.automationResult);
    if (table === 'quick_replies') return query(mocks.quickReplyResult);
    if (table === 'conversations') {
      return query({ data: mocks.conversations, error: null }, (start) => ({
        data: mocks.conversations.slice(start, start + 500),
        error: null,
      }));
    }
    if (table === 'products')
      return query({ data: mocks.products, error: null });
    throw new Error(`Unexpected table ${table}`);
  });
  mocks.rpc.mockImplementation(() => ({
    range: vi.fn((start: number) =>
      Promise.resolve({
        data: mocks.contactPages[Math.floor(start / 500)]?.data ?? [],
        error: mocks.contactPages[Math.floor(start / 500)]?.error ?? null,
      }),
    ),
  }));
  mocks.createClient.mockResolvedValue({
    from: mocks.from,
    rpc: mocks.rpc,
  });
});

function input(overrides: Record<string, unknown> = {}) {
  return {
    listId: ids.list,
    template: { kind: 'automation', code: 'M10' },
    ...overrides,
  };
}

describe('prepareAssistedSendAction', () => {
  it('preserves list order and skips opt-outs, missing conversations, and demos', async () => {
    await expect(prepareAssistedSendAction(input())).resolves.toEqual({
      listName: 'Perdidos por preço',
      templateBody: 'Oi, {name}!',
      items: [
        {
          contactId: ids.first,
          conversationId: 'sales-conversation',
          name: 'Ana Costa',
          model: 'Zenthor ZTX Branca',
        },
        {
          contactId: ids.last,
          conversationId: 'last-conversation',
          name: 'Dani Alves',
          model: null,
        },
      ],
      skippedNoConversation: 1,
      skippedDemo: 1,
    });
    expect(mocks.rpc).toHaveBeenCalledWith('list_contacts', {
      p_filters: {},
    });
  });

  it('intersects selected ids while retaining list order', async () => {
    await expect(
      prepareAssistedSendAction(input({ contactIds: [ids.last, ids.first] })),
    ).resolves.toMatchObject({
      items: [
        { contactId: ids.first, conversationId: 'sales-conversation' },
        { contactId: ids.last, conversationId: 'last-conversation' },
      ],
    });
  });

  it('loads active quick replies by id', async () => {
    await expect(
      prepareAssistedSendAction(
        input({
          template: {
            kind: 'quick_reply',
            id: '880e8400-e29b-41d4-a716-446655440002',
          },
        }),
      ),
    ).resolves.toMatchObject({ templateBody: 'Olá, {name}!' });
  });

  it('rejects an inactive quick reply', async () => {
    mocks.quickReplyResult = { data: null, error: null };

    await expect(
      prepareAssistedSendAction(
        input({
          template: {
            kind: 'quick_reply',
            id: '880e8400-e29b-41d4-a716-446655440002',
          },
        }),
      ),
    ).resolves.toEqual({
      error: ptBR.contacts.assistedSend.templateUnavailable,
    });
  });

  it('rejects an unreadable list', async () => {
    mocks.listResult = { data: null, error: null };

    await expect(prepareAssistedSendAction(input())).resolves.toEqual({
      error: ptBR.contacts.assistedSend.listUnavailable,
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('caps an unselected run at 500 contacts', async () => {
    const cappedContacts = Array.from({ length: 550 }, (_, index) => ({
      id: `contact-${index}`,
      name: `Contato ${index}`,
      phone_e164: null,
      model_interest_id: null,
      opt_out: false,
      is_demo: false,
    }));
    mocks.contactPages = [
      { data: cappedContacts.slice(0, 500), error: null },
      { data: cappedContacts.slice(500), error: null },
    ];
    mocks.conversations = [];

    await expect(prepareAssistedSendAction(input())).resolves.toMatchObject({
      items: [],
      skippedNoConversation: 500,
    });
  });

  it('rejects selections over 500 contacts', async () => {
    await expect(
      prepareAssistedSendAction(
        input({
          contactIds: Array.from({ length: 501 }, () => ids.first),
        }),
      ),
    ).resolves.toEqual({
      error: ptBR.contacts.assistedSend.prepareError,
    });
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
