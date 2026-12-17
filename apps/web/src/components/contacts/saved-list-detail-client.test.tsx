// @vitest-environment jsdom

import type { ComponentProps } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Database } from '@zenthor/db';
import { SavedListDetailClient } from './saved-list-detail-client';

type Contact =
  Database['public']['Functions']['list_contacts']['Returns'][number];

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: ComponentProps<'a'>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/components/contacts/saved-list-filter-editor', () => ({
  SavedListFilterEditor: () => null,
}));
vi.mock('@/components/contacts/assisted-send-dialog', () => ({
  AssistedSendDialog: ({
    contactIds,
    open,
  }: {
    contactIds?: string[];
    open: boolean;
  }) =>
    open ? <div role="dialog">{JSON.stringify(contactIds ?? null)}</div> : null,
}));

afterEach(() => cleanup());

function contact(id: string, name: string): Contact {
  return {
    id,
    name,
    phone_e164: '+5511999999999',
    city: 'Goiânia',
    model_interest_id: null,
    lost_at: '2026-06-02T12:00:00.000Z',
    recovery_date: '2026-06-04',
    assignee_kind: 'user',
    assignee_user_id: null,
  } as Contact;
}

function props(
  page = 1,
  contacts = [contact('contact-1', 'Ana'), contact('contact-2', 'Bia')],
) {
  return {
    canEdit: false,
    canExport: false,
    canShare: false,
    contacts,
    count: 2,
    filterOptions: {
      lostReasons: [],
      products: [],
      sourceDetails: [],
      assignees: [],
      tags: [],
      stages: [],
    },
    filters: {},
    hasLoadError: false,
    labels: {},
    listId: 'list-1',
    listName: 'Lista de teste',
    ownerId: 'user-1',
    page,
    pageSize: 25,
    profiles: [],
    products: [],
    shared: false,
    storeName: null,
    templates: [
      {
        key: 'automation:M10',
        label: 'Retomada de perdido',
        template: { kind: 'automation' as const, code: 'M10' as const },
      },
    ],
    totalPages: 1,
  };
}

describe('SavedListDetailClient assisted-send selection', () => {
  it('disables CSV export when the saved list has no contacts', () => {
    render(<SavedListDetailClient {...props(1, [])} canExport count={0} />);

    expect(screen.getByRole('button', { name: 'Exportar CSV' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(screen.queryByRole('link', { name: 'Exportar CSV' })).toBeNull();
    expect(
      screen.getByText('Nenhum contato corresponde aos filtros desta lista.'),
    ).not.toBeNull();
  });

  it('selects only the current page and opens assisted send for every viewer', async () => {
    render(<SavedListDetailClient {...props()} />);

    fireEvent.click(
      screen.getByRole('checkbox', {
        name: 'Selecionar todos os contatos desta página',
      }),
    );

    expect(
      screen
        .getByRole('checkbox', { name: 'Selecionar Ana' })
        .getAttribute('aria-checked'),
    ).toBe('true');
    expect(
      screen
        .getByRole('checkbox', { name: 'Selecionar Bia' })
        .getAttribute('aria-checked'),
    ).toBe('true');
    expect(screen.getByRole('status').textContent).toBe('2 selecionados');

    fireEvent.click(
      screen.getByRole('button', { name: 'Enviar mensagem assistida' }),
    );

    expect(screen.getByRole('dialog').textContent).toContain('contact-1');
    expect(screen.getByRole('dialog').textContent).toContain('contact-2');
  });

  it('clears selection when the current page changes', async () => {
    const view = render(<SavedListDetailClient {...props()} />);
    fireEvent.click(
      screen.getByRole('checkbox', {
        name: 'Selecionar todos os contatos desta página',
      }),
    );

    view.rerender(
      <SavedListDetailClient {...props(2, [contact('contact-3', 'Caio')])} />,
    );

    await waitFor(() => {
      expect(screen.queryByRole('status')).toBeNull();
      expect(
        screen
          .getByRole('checkbox', { name: 'Selecionar Caio' })
          .getAttribute('aria-checked'),
      ).toBe('false');
    });
  });
});
