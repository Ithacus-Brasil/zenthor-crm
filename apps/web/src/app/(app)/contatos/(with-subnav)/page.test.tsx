import { Children, isValidElement } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ExportCsvButton } from '@/components/contacts/export-csv-button';
import { PageHeader } from '@/components/app/page-header';
import ContactsPage from './page';

const mocks = vi.hoisted(() => ({
  buildContactsQuery: vi.fn(),
  createClient: vi.fn(),
  getCurrentUser: vi.fn(),
}));

vi.mock('@/lib/auth/current-user', () => ({
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock('@/lib/contacts/query', () => ({
  buildContactsQuery: mocks.buildContactsQuery,
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}));

function tableQuery(data: unknown[]) {
  const result = { data, error: null };
  const query = {
    order: vi.fn(() => query),
    select: vi.fn(() => query),
    then: (resolve: (value: typeof result) => unknown) =>
      Promise.resolve(result).then(resolve),
  };
  return query;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getCurrentUser.mockResolvedValue({
    fullName: 'Admin Local',
    id: 'admin-1',
    permissions: ['contacts.export'],
    roleKey: 'admin',
  });
  mocks.createClient.mockResolvedValue({
    from: () => tableQuery([]),
  });
  mocks.buildContactsQuery.mockReturnValue({
    range: vi.fn().mockResolvedValue({
      count: 0,
      data: [],
      error: null,
    }),
  });
});

describe('ContactsPage CSV export', () => {
  it('passes the filtered contact count to the disabled export control', async () => {
    const page = await ContactsPage({
      searchParams: Promise.resolve({}),
    });
    const header = Children.toArray(page.props.children).find(
      (child) => isValidElement(child) && child.type === PageHeader,
    );

    if (!isValidElement(header)) throw new Error('PageHeader was not rendered');
    const actionsElement = (header.props as ComponentProps<typeof PageHeader>)
      .actions;
    const actionChildren = isValidElement(actionsElement)
      ? (actionsElement.props as { children?: ReactNode }).children
      : actionsElement;
    const actions = Children.toArray(actionChildren);
    const exportButton = actions.find(
      (child) => isValidElement(child) && child.type === ExportCsvButton,
    );

    if (!isValidElement(exportButton)) {
      throw new Error('ExportCsvButton was not rendered');
    }
    const exportButtonProps = exportButton.props as ComponentProps<
      typeof ExportCsvButton
    >;
    expect(exportButtonProps.rowCount).toBe(0);
    expect(exportButtonProps.disabledDescription).toBe(
      'Nenhum contato para exportar.',
    );
  });
});
