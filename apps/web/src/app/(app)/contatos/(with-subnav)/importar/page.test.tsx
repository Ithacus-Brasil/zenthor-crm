import { Children, isValidElement } from 'react';
import type { ComponentProps } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PageHeader } from '@/components/app/page-header';
import { ImportContactsForm } from '@/components/contacts/import-contacts-form';
import { ptBR } from '@/lib/i18n/pt-BR';
import ContactImportPage from './page';

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  notFound: vi.fn(),
}));

vi.mock('@/lib/auth/current-user', () => ({
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock('next/navigation', () => ({
  notFound: mocks.notFound,
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getCurrentUser.mockResolvedValue({
    permissions: ['contacts.import'],
  });
});

describe('ContactImportPage', () => {
  it('renders the required title, subtitle, and form for import admins', async () => {
    const page = await ContactImportPage();
    const children = Children.toArray(page.props.children);
    const header = children.find(
      (child) => isValidElement(child) && child.type === PageHeader,
    );

    expect(header).toBeTruthy();
    if (!isValidElement(header)) throw new Error('PageHeader was not rendered');
    const headerProps = header.props as ComponentProps<typeof PageHeader>;
    expect(headerProps.title).toBe(ptBR.contacts.import.title);
    expect(headerProps.subtitle).toBe(ptBR.contacts.import.subtitle);
    expect(
      children.some(
        (child) => isValidElement(child) && child.type === ImportContactsForm,
      ),
    ).toBe(true);
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it('returns not found for users without contacts.import', async () => {
    mocks.getCurrentUser.mockResolvedValue({ permissions: [] });
    mocks.notFound.mockImplementation(() => {
      throw new Error('NEXT_NOT_FOUND');
    });

    await expect(ContactImportPage()).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
