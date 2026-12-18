import { Children, isValidElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ContactRecord } from '@/components/contacts/contact-record';
import ContactPage from './page';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  getCurrentUser: vi.fn(),
  loadContactTasks: vi.fn(),
  loadNextScheduledVisit: vi.fn(),
  loadVisitDialogData: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error('not found');
  }),
  updateContactAction: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}));
vi.mock('@/lib/auth/current-user', () => ({
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock('@/lib/agenda/page-data', () => ({
  loadNextScheduledVisit: mocks.loadNextScheduledVisit,
  loadVisitDialogData: mocks.loadVisitDialogData,
}));
vi.mock('@/lib/tasks/page-data', () => ({
  loadContactTasks: mocks.loadContactTasks,
}));
vi.mock('@/components/contacts/contact-record', () => ({
  ContactRecord: () => null,
}));
vi.mock('@/app/(app)/contatos/actions', () => ({
  updateContactAction: mocks.updateContactAction,
}));
vi.mock('next/navigation', () => ({
  notFound: mocks.notFound,
}));

describe('ContactPage anonymized contact', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does not load or pass contact history, visits, tasks, sales, or notes', async () => {
    const contactId = '11111111-1111-4111-8111-111111111111';
    const anonymizedAt = '2026-12-18T12:00:00.000Z';
    const query = {
      eq: vi.fn(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: { id: contactId, anonymized_at: anonymizedAt },
        error: null,
      }),
      select: vi.fn(),
    };
    query.eq.mockReturnValue(query);
    query.select.mockReturnValue(query);
    const from = vi.fn(() => query);
    mocks.createClient.mockResolvedValue({ from });
    mocks.getCurrentUser.mockResolvedValue({
      id: '22222222-2222-4222-8222-222222222222',
      permissions: ['contacts.anonymize'],
      roleKey: 'admin',
    });

    const element = await ContactPage({
      params: Promise.resolve({ id: contactId }),
      searchParams: Promise.resolve({}),
    });
    const contactRecord = Children.toArray(element.props.children).find(
      (child) => isValidElement(child) && child.type === ContactRecord,
    );
    if (!isValidElement(contactRecord)) {
      throw new Error('ContactRecord was not rendered');
    }
    const props = contactRecord.props as Record<string, unknown>;

    expect(from).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith('contacts');
    expect(query.select).toHaveBeenCalledWith('id, anonymized_at');
    expect(props.contact).toEqual({
      id: contactId,
      anonymized_at: anonymizedAt,
    });
    expect(props.activities).toEqual([]);
    expect(props.sales).toEqual([]);
    expect(props.nextVisit).toBeNull();
    expect(props.contactTasks).toEqual({ open: [], done: [] });
    expect(mocks.loadNextScheduledVisit).not.toHaveBeenCalled();
    expect(mocks.loadVisitDialogData).not.toHaveBeenCalled();
    expect(mocks.loadContactTasks).not.toHaveBeenCalled();
  });
});
