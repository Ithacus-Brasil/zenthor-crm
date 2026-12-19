// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContactNextVisitCard } from './contact-next-visit-card';
import type { AgendaVisit, VisitDialogData } from '@/lib/agenda/page-data';
import type { VisitContactOption } from '@/lib/visits/types';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock('@/components/visits/visit-details', () => ({
  VisitDetails: ({
    onOpenChange,
    open,
  }: {
    onOpenChange: (open: boolean) => void;
    open: boolean;
  }) =>
    open ? (
      <div aria-label="visit-details" role="dialog">
        <button onClick={() => onOpenChange(false)} type="button">
          Fechar detalhes
        </button>
      </div>
    ) : null,
}));

vi.mock('@/components/visits/visit-dialog', () => ({
  VisitDialog: ({ mode, visit }: { mode: string; visit?: AgendaVisit }) => (
    <div aria-label="visit-dialog" role="dialog">
      {mode} {visit?.id}
    </div>
  ),
}));

afterEach(cleanup);

const contact: VisitContactOption = {
  assigneeUserId: 'seller-1',
  id: 'contact-1',
  modelInterestId: null,
  name: 'Mariana Costa',
  phone: '+5511994621347',
};

const data: VisitDialogData = {
  canReassign: true,
  currentUserId: 'seller-1',
  defaultM6Enabled: false,
  holidays: [],
  hours: [],
  m5At: '08:00',
  m5Enabled: false,
  m6MinutesBefore: 30,
  profiles: [],
  products: [],
};

const visit = {
  id: 'visit-1',
  contact_id: 'contact-1',
  seller_id: 'seller-1',
  product_id: null,
  starts_at: '2026-12-15T13:00:00.000Z',
  duration_min: 60,
  status: 'scheduled',
  confirmed_at: null,
  notes: null,
  send_reminder_m6: false,
  cancel_reason: null,
  contact: null,
  productModel: null,
  scheduledMessages: [],
  sellerName: 'Ana Costa',
} satisfies AgendaVisit;

describe('ContactNextVisitCard', () => {
  it('shows translated sent and skipped automation states', () => {
    render(
      <ContactNextVisitCard
        contact={contact}
        data={data}
        visit={{
          ...visit,
          scheduledMessages: [
            {
              id: 'message-m5',
              code: 'M5',
              scheduled_for: '2026-12-15T13:00:00.000Z',
              status: 'sent',
              skip_reason: null,
            },
            {
              id: 'message-m6',
              code: 'M6',
              scheduled_for: '2026-12-15T13:30:00.000Z',
              status: 'skipped',
              skip_reason: 'opt_out',
            },
          ],
        }}
      />,
    );

    expect(screen.getByText('Confirmação')).not.toBeNull();
    expect(screen.getByText(/^Enviada às 10:00/)).not.toBeNull();
    expect(screen.getByText('Lembrete 30 min antes (opcional)')).not.toBeNull();
    expect(
      screen.getByText(/^Não enviada: contato não quer receber mensagens/),
    ).not.toBeNull();
  });

  it('reschedules its visit after the details selection is closed', () => {
    render(
      <ContactNextVisitCard contact={contact} data={data} visit={visit} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Registrar visita' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fechar detalhes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remarcar' }));

    expect(
      screen.getByRole('dialog', { name: 'visit-dialog' }).textContent,
    ).toBe('reschedule visit-1');
  });
});
