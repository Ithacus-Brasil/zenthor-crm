import type { ComponentProps, ReactElement, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EmptyState } from '@/components/ui/empty-state';
import { StockList } from '@/components/inventory/stock-list';
import StockPage from './page';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  getCurrentUser: vi.fn(),
  getSignedMediaUrls: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}));
vi.mock('@/lib/auth/current-user', () => ({
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock('@/lib/inventory/media-server', () => ({
  getSignedMediaUrls: mocks.getSignedMediaUrls,
}));

type StockListProps = ComponentProps<typeof StockList>;

const products = [
  {
    id: 'active-model',
    model: 'Modelo ativo',
    version: null,
    range_km: null,
    battery_type: null,
    battery_removable: null,
    active: true,
    position: 1,
  },
  {
    id: 'active-no-colors',
    model: 'Modelo sem cor',
    version: null,
    range_km: null,
    battery_type: null,
    battery_removable: null,
    active: true,
    position: 2,
  },
  {
    id: 'inactive-model',
    model: 'Modelo inativo',
    version: null,
    range_km: null,
    battery_type: null,
    battery_removable: null,
    active: false,
    position: 3,
  },
];

const variants = [
  {
    id: 'active-variant',
    product_id: 'active-model',
    color: 'Azul',
    color_hex: null,
    quantity: 2,
    created_at: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'inactive-variant',
    product_id: 'inactive-model',
    color: 'Vermelha',
    color_hex: null,
    quantity: 0,
    created_at: '2026-01-02T00:00:00.000Z',
  },
];

function createQuery(data: unknown) {
  const result = { data, error: null };
  const query = {
    select: vi.fn(),
    order: vi.fn(),
    in: vi.fn(),
    eq: vi.fn(),
    not: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue(result),
    then: vi.fn((resolve: (value: typeof result) => unknown) =>
      Promise.resolve(result).then(resolve),
    ),
  };
  const returnQuery = () => query;

  query.select.mockImplementation(returnQuery);
  query.order.mockImplementation(returnQuery);
  query.in.mockImplementation(returnQuery);
  query.eq.mockImplementation(returnQuery);
  query.not.mockImplementation(returnQuery);

  return query;
}

function textContent(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) return node.map(textContent).join(' ');
  if (node && typeof node === 'object' && 'props' in node) {
    return textContent(
      (node as ReactElement<{ children?: ReactNode }>).props.children,
    );
  }
  return '';
}

function findElement(
  node: ReactNode,
  type: ReactElement['type'],
): ReactElement | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const match = findElement(child, type);
      if (match) return match;
    }
    return undefined;
  }
  if (!node || typeof node !== 'object' || !('props' in node)) {
    return undefined;
  }

  const element = node as ReactElement<{ children?: ReactNode }>;
  if (element.type === type) return element;
  return findElement(element.props.children, type);
}

async function getStockListProps(
  searchParams: Record<string, string | string[] | undefined> = {},
  productRows = products,
): Promise<StockListProps> {
  const queries = {
    products: createQuery(productRows),
    product_variants: createQuery(variants),
    product_media: createQuery([]),
    pipeline_stages: createQuery({ id: 'lost-stage' }),
    contacts: createQuery([]),
  };

  mocks.getCurrentUser.mockResolvedValue({
    id: 'admin',
    permissions: ['inventory.edit'],
  });
  mocks.getSignedMediaUrls.mockResolvedValue(new Map());
  mocks.createClient.mockResolvedValue({
    from: (table: keyof typeof queries) => queries[table],
  });

  const page = await StockPage({ searchParams: Promise.resolve(searchParams) });
  const stockList = findElement(page, StockList);

  if (!stockList) {
    throw new Error('StockList was not rendered');
  }

  return stockList.props as StockListProps;
}

describe('StockPage status filters', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('defaults to active models only', async () => {
    const stockList = await getStockListProps();
    const productsText = textContent(stockList.children);

    expect(stockList.status).toBe('ativos');
    expect(productsText).toContain('Modelo ativo');
    expect(productsText).toContain('Modelo sem cor');
    expect(productsText).not.toContain('Modelo inativo');
    expect(textContent(stockList.summary)).toMatch(/2\s+modelos/);
  });

  it('shows only inactive models for status=inativos', async () => {
    const stockList = await getStockListProps({ status: 'inativos' });
    const productsText = textContent(stockList.children);

    expect(stockList.status).toBe('inativos');
    expect(productsText).toContain('Modelo inativo');
    expect(productsText).not.toContain('Modelo ativo');
    expect(textContent(stockList.summary)).toMatch(/1\s+modelos/);
    expect(textContent(stockList.summary)).toMatch(/1\s+cores zeradas/);
  });

  it('shows active and inactive models for status=todos', async () => {
    const stockList = await getStockListProps({ status: 'todos' });
    const productsText = textContent(stockList.children);

    expect(stockList.status).toBe('todos');
    expect(productsText).toContain('Modelo ativo');
    expect(productsText).toContain('Modelo inativo');
  });

  it('maps the legacy inativos=1 parameter to all models', async () => {
    const stockList = await getStockListProps({ inativos: '1' });

    expect(stockList.status).toBe('todos');
    expect(textContent(stockList.children)).toContain('Modelo inativo');
  });

  it('shows an action-free empty state when there are no inactive models', async () => {
    const stockList = await getStockListProps(
      { status: 'inativos' },
      products.filter((product) => product.active),
    );
    const emptyState = findElement(stockList.emptyState, EmptyState);

    expect(stockList.hasResults).toBe(false);
    expect(emptyState).toBeTruthy();
    expect((emptyState?.props as ComponentProps<typeof EmptyState>).title).toBe(
      'Nenhum modelo inativo',
    );
    expect(
      (emptyState?.props as ComponentProps<typeof EmptyState>).action,
    ).toBeUndefined();
  });

  it('shows an empty color row for a model without colors', async () => {
    const stockList = await getStockListProps();

    expect(textContent(stockList.children)).toContain('Nenhuma cor cadastrada');
  });
});
