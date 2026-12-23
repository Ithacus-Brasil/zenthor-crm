// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@/test-utils';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VisitDialog } from './visit-dialog';
import type { OpeningHours } from '@zenthor/core';
import type {
  AgendaProductOption,
  AgendaProfileOption,
  AgendaVisit,
} from '@/lib/agenda/page-data';
import type { VisitContactOption } from '@/lib/visits/types';

Element.prototype.scrollIntoView = vi.fn();

const { rescheduleVisit, scheduleVisit, searchContacts } = vi.hoisted(() => ({
  rescheduleVisit: vi.fn(),
  scheduleVisit: vi.fn(),
  searchContacts: vi.fn(),
}));

vi.mock('@/app/(app)/agenda/actions', () => ({
  rescheduleVisitAction: rescheduleVisit,
  scheduleVisitAction: scheduleVisit,
  searchVisitContactsAction: searchContacts,
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-14T12:00:00.000Z'));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  scheduleVisit.mockResolvedValue({ ok: true, visitId: 'visit-1' });
  rescheduleVisit.mockResolvedValue({ ok: true, visitId: 'visit-2' });
  searchContacts.mockResolvedValue({ contacts: [] });
});

const hours: OpeningHours = [
  { weekday: 0, opensAt: null, closesAt: null, closed: true },
  { weekday: 1, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 2, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 3, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 4, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 5, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 6, opensAt: '08:00', closesAt: '12:00', closed: false },
];

const contact: VisitContactOption = {
  assigneeUserId: 'user-1',
  id: 'contact-1',
  modelInterestId: 'product-1',
  name: 'Mariana Costa',
  phone: '+5511999001008',
};
const unassignedContact: VisitContactOption = {
  ...contact,
  assigneeUserId: null,
  id: 'contact-unassigned',
  name: 'Lead sem responsável',
};
const assignedContact: VisitContactOption = {
  ...contact,
  assigneeUserId: 'user-2',
  id: 'contact-assigned',
  name: 'Lead atribuído',
};

const profiles: AgendaProfileOption[] = [
  { id: 'user-1', fullName: 'Ana Costa' },
  { id: 'user-2', fullName: 'Paulo Lima' },
];

const products: AgendaProductOption[] = [
  {
    id: 'product-1',
    brand: 'Zenthor',
    model: 'ZTX',
    version: 'Premium',
  },
];

function renderDialog(
  overrides: Partial<ComponentProps<typeof VisitDialog>> = {},
) {
  return render(
    <VisitDialog
      canReassign
      canScheduleUnassigned={false}
      contact={contact}
      currentUserId="user-1"
      holidays={[]}
      hours={hours}
      initialDate="2026-12-14"
      initialTime="10:00"
      m5At="08:00"
      m5Enabled
      mode="create"
      onOpenChange={vi.fn()}
      onSuccess={vi.fn()}
      open
      profiles={profiles}
      products={products}
      {...overrides}
    />,
  );
}

describe('VisitDialog', () => {
  it('previews same-day confirmation', () => {
    renderDialog();

    expect(screen.getByText('Mariana Costa · (11) 99900-1008')).not.toBeNull();
    expect(
      screen.getByRole('combobox', { name: 'Horário' }).textContent,
    ).toContain('10h');
    expect(screen.queryByText('Contato *')).toBeNull();
    expect(screen.queryByText('ZTX', { exact: true })).toBeNull();
    expect(
      screen.getByText(
        'Confirmação das 08:00: não será enviada (visita no mesmo dia)',
      ),
    ).not.toBeNull();
    expect(screen.getByText('O lead vai para Visita agendada.')).not.toBeNull();
  });

  it('does not offer unassigned contacts when the user cannot claim them', async () => {
    searchContacts.mockResolvedValueOnce({
      contacts: [unassignedContact, assignedContact],
    });
    renderDialog({
      canReassign: false,
      canScheduleUnassigned: false,
      contact: undefined,
    });

    fireEvent.change(screen.getByRole('combobox', { name: 'Contato *' }), {
      target: { value: 'Lead' },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(searchContacts).toHaveBeenCalledWith('Lead');

    expect(
      screen.queryByRole('option', { name: /Lead sem responsável/ }),
    ).toBeNull();
    expect(
      screen.getByRole('option', { name: /Lead atribuído/ }),
    ).not.toBeNull();
  });

  it('offers unassigned contacts when the user can claim them', async () => {
    searchContacts.mockResolvedValueOnce({
      contacts: [unassignedContact, assignedContact],
    });
    renderDialog({
      canReassign: false,
      canScheduleUnassigned: true,
      contact: undefined,
    });

    fireEvent.change(screen.getByRole('combobox', { name: 'Contato *' }), {
      target: { value: 'Lead' },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(searchContacts).toHaveBeenCalledWith('Lead');

    expect(
      screen.getByRole('option', { name: /Lead sem responsável/ }),
    ).not.toBeNull();
  });

  it.each(['', '2026-02-31'])(
    'keeps scheduling disabled for an empty or invalid date (%s)',
    (date) => {
      renderDialog({ initialDate: date, initialTime: '10:00' });

      expect(screen.getByRole('combobox', { name: 'Horário' })).toHaveProperty(
        'disabled',
        true,
      );
      expect(
        screen.getByRole('button', { name: 'Agendar visita' }),
      ).toHaveProperty('disabled', true);
      fireEvent.submit(document.getElementById('visit-dialog-form')!);
      expect(screen.queryByRole('alert')).toBeNull();
      expect(scheduleVisit).not.toHaveBeenCalled();
    },
  );

  it('previews automatic next-day confirmation', () => {
    renderDialog({
      initialDate: '2026-12-15',
    });

    expect(
      screen.getByText('Confirmação às 08:00 do dia: automática'),
    ).not.toBeNull();
  });

  it('keeps the selected time when a longer duration still fits', () => {
    renderDialog({ initialTime: '' });

    const timeSelect = screen.getByRole('combobox', { name: 'Horário' });
    expect(timeSelect.textContent).toContain('9h30');
    fireEvent.keyDown(timeSelect, { key: 'Enter' });
    fireEvent.click(screen.getByRole('option', { name: '10h30' }));
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Duração' }), {
      key: 'Enter',
    });
    fireEvent.click(screen.getByRole('option', { name: '90 min' }));

    expect(
      screen.getByRole('combobox', { name: 'Horário' }).textContent,
    ).toContain('10h30');
  });

  it('asks for a time without auto-selecting when the chosen time no longer fits', () => {
    renderDialog({ initialTime: '17:00' });

    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Duração' }), {
      key: 'Enter',
    });
    fireEvent.click(screen.getByRole('option', { name: '90 min' }));

    expect(screen.getByText('Escolha um horário')).not.toBeNull();
    expect(
      screen.getByRole('button', { name: 'Agendar visita' }),
    ).toHaveProperty('disabled', true);
  });

  it('keeps the seller fixed to the current user when reassignment is unavailable', () => {
    renderDialog({ canReassign: false });

    const seller = screen.getByRole('combobox', { name: 'Vendedor' });
    expect(seller.getAttribute('disabled')).not.toBeNull();
    expect(seller.textContent).toBe('Ana Costa');
  });

  it('falls back from an inactive contact assignee to the active current user', () => {
    renderDialog({
      contact: {
        ...contact,
        assigneeUserId: 'inactive-user',
        assigneeName: 'Pedro Inativo',
      },
    });

    expect(
      screen.getByRole('combobox', { name: 'Vendedor' }).textContent,
    ).toContain('Ana Costa');
    expect(
      screen.getByText('Pedro Inativo está inativo; escolha outro vendedor'),
    ).not.toBeNull();
  });

  it('falls back to the first active seller when the visit seller and current user are inactive', () => {
    const visit = {
      id: 'visit-inactive',
      contact_id: 'contact-1',
      seller_id: 'inactive-seller',
      product_id: null,
      starts_at: '2026-12-15T13:00:00.000Z',
      duration_min: 60,
      status: 'scheduled',
      confirmed_at: null,
      notes: null,
      cancel_reason: null,
      contact: null,
      productModel: null,
      scheduledMessages: [],
      sellerName: 'Pedro Inativo',
    } satisfies AgendaVisit;
    renderDialog({
      contact: undefined,
      currentUserId: 'inactive-current',
      mode: 'reschedule',
      profiles: [{ id: 'user-2', fullName: 'Paulo Lima' }],
      visit,
    });

    const seller = screen.getByRole('combobox', { name: 'Vendedor' });
    expect(seller.textContent).toContain('Paulo Lima');
    expect(seller).toHaveProperty('disabled', false);
    expect(
      screen.getByText('Pedro Inativo está inativo; escolha outro vendedor'),
    ).not.toBeNull();
  });

  it('uses the active contact owner when the visit seller is inactive', () => {
    const visit = {
      id: 'visit-inactive',
      contact_id: 'contact-1',
      seller_id: 'inactive-seller',
      product_id: null,
      starts_at: '2026-12-15T13:00:00.000Z',
      duration_min: 60,
      status: 'scheduled',
      confirmed_at: null,
      notes: null,
      cancel_reason: null,
      contact: {
        assigneeUserId: 'user-2',
        conversationId: null,
        id: 'contact-1',
        modelInterestId: 'product-1',
        name: 'Mariana Costa',
        phone: '+5511999001008',
      },
      productModel: null,
      scheduledMessages: [],
      sellerName: 'Pedro Inativo',
    } satisfies AgendaVisit;
    renderDialog({
      contact: undefined,
      currentUserId: 'user-1',
      mode: 'reschedule',
      visit,
    });

    expect(
      screen.getByRole('combobox', { name: 'Vendedor' }).textContent,
    ).toContain('Paulo Lima');
    expect(
      screen.getByText('Pedro Inativo está inativo; escolha outro vendedor'),
    ).not.toBeNull();
  });

  it('falls back to the active current user when the contact has no active owner', () => {
    const visit = {
      id: 'visit-inactive',
      contact_id: 'contact-1',
      seller_id: 'inactive-seller',
      product_id: null,
      starts_at: '2026-12-15T13:00:00.000Z',
      duration_min: 60,
      status: 'scheduled',
      confirmed_at: null,
      notes: null,
      cancel_reason: null,
      contact: {
        assigneeUserId: 'inactive-owner',
        conversationId: null,
        id: 'contact-1',
        modelInterestId: 'product-1',
        name: 'Mariana Costa',
        phone: '+5511999001008',
      },
      productModel: null,
      scheduledMessages: [],
      sellerName: 'Pedro Inativo',
    } satisfies AgendaVisit;
    renderDialog({
      contact: undefined,
      currentUserId: 'user-1',
      mode: 'reschedule',
      visit,
    });

    expect(
      screen.getByRole('combobox', { name: 'Vendedor' }).textContent,
    ).toContain('Ana Costa');
    expect(
      screen.getByText('Pedro Inativo está inativo; escolha outro vendedor'),
    ).not.toBeNull();
  });

  it('keeps the reschedule model, duration, and notes read-only', () => {
    const visit = {
      id: 'visit-2',
      starts_at: '2026-12-15T13:00:00.000Z',
      duration_min: 90,
      seller_id: 'user-2',
      product_id: 'product-1',
      productModel: 'ZTX Premium',
      notes: 'Confirmar entrada lateral',
      contact: null,
    } as unknown as AgendaVisit;

    renderDialog({
      contact: undefined,
      initialDate: undefined,
      initialTime: undefined,
      mode: 'reschedule',
      visit,
    });

    expect(screen.getByText('90 min')).not.toBeNull();
    expect(screen.getByText('ZTX Premium')).not.toBeNull();
    expect(screen.getByRole('textbox', { name: 'Observações' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(screen.queryByText('O lead vai para Visita agendada.')).toBeNull();
  });
});
