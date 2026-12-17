// @vitest-environment jsdom

import { cleanup, render, screen, waitFor, within } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HolidaysPanel, StoreSettingsForm } from './store-forms';

const mocks = vi.hoisted(() => ({
  addHolidayAction: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  removeHolidayAction: vi.fn(),
  saveStoreSettingsAction: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));

vi.mock('@/app/(app)/ajustes/actions', () => ({
  addHolidayAction: mocks.addHolidayAction,
  removeHolidayAction: mocks.removeHolidayAction,
  saveStoreSettingsAction: mocks.saveStoreSettingsAction,
}));

const store = {
  store_name: 'Loja exemplo',
  legal_name: null,
  address: null,
  map_link: null,
  phone: null,
};

const hours = Array.from({ length: 7 }, (_, weekday) => ({
  weekday,
  closed: weekday === 0,
  opens_at: weekday === 0 ? null : '09:00',
  closes_at: weekday === 0 ? null : '18:00',
}));

function renderStoreSettings(editable = true) {
  return render(
    <>
      <StoreSettingsForm editable={editable} hours={hours} store={store} />
      <HolidaysPanel editable={editable} holidays={[]} />
    </>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  mocks.addHolidayAction.mockResolvedValue(null);
  mocks.removeHolidayAction.mockResolvedValue(null);
  mocks.saveStoreSettingsAction.mockResolvedValue(null);
});

describe('StoreSettingsForm', () => {
  it('uses one form for store details and the seven opening-hour rows', () => {
    renderStoreSettings();

    const storeName = screen.getByLabelText(/Nome da loja/);
    const mondayOpening = screen.getByLabelText('Segunda-feira · Abre');
    const sundayOpening = screen.getByLabelText('Domingo · Abre');

    expect(storeName.closest('form')).toBe(mondayOpening.closest('form'));
    expect(screen.getAllByRole('row')).toHaveLength(8);
    expect(
      screen.getAllByRole('button', { name: 'Salvar alterações' }),
    ).toHaveLength(1);
    expect((sundayOpening as HTMLInputElement).disabled).toBe(true);
    expect((sundayOpening as HTMLInputElement).value).toBe('—');
    expect(sundayOpening.getAttribute('type')).not.toBe('time');
    expect(document.querySelector('input[name="opens_at_0"]')).toBeNull();
  });

  it('shows a validation error inline on the opening-hours row', async () => {
    const user = userEvent.setup();
    mocks.saveStoreSettingsAction.mockResolvedValue({
      error: 'O horário de fechamento deve ser após o horário de abertura.',
      fieldErrors: {
        closes_at_1: [
          'O horário de fechamento deve ser após o horário de abertura.',
        ],
      },
    });
    renderStoreSettings();

    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    await waitFor(() =>
      expect(
        screen
          .getByLabelText('Segunda-feira · Fecha')
          .getAttribute('aria-invalid'),
      ).toBe('true'),
    );
    const mondayClosing = screen.getByLabelText('Segunda-feira · Fecha');
    expect(mondayClosing.getAttribute('aria-invalid')).toBe('true');
    expect(mondayClosing.getAttribute('aria-describedby')).toBe(
      'closes_at_1-error',
    );
    expect(document.getElementById('closes_at_1-error')?.textContent).toContain(
      'O horário de fechamento deve ser após o horário de abertura.',
    );
  });

  it('discards changes and resets server values after confirming cancellation', async () => {
    const user = userEvent.setup();
    renderStoreSettings();

    const storeName = screen.getByLabelText(/Nome da loja/) as HTMLInputElement;
    const mondayOpening = screen.getByLabelText(
      'Segunda-feira · Abre',
    ) as HTMLInputElement;
    await user.clear(storeName);
    await user.type(storeName, 'Loja alterada');
    await user.clear(mondayOpening);
    await user.type(mondayOpening, '10:00');
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Descartar alterações?');
    await user.click(within(dialog).getByRole('button', { name: 'Descartar' }));

    expect(
      (screen.getByLabelText(/Nome da loja/) as HTMLInputElement).value,
    ).toBe('Loja exemplo');
    expect(
      (screen.getByLabelText('Segunda-feira · Abre') as HTMLInputElement).value,
    ).toBe('09:00');
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps Loja edits when cancellation is dismissed', async () => {
    const user = userEvent.setup();
    renderStoreSettings();

    const storeName = screen.getByLabelText(/Nome da loja/) as HTMLInputElement;
    await user.clear(storeName);
    await user.type(storeName, 'Loja alterada');
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    const dialog = screen.getByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', { name: 'Continuar editando' }),
    );

    expect(storeName.value).toBe('Loja alterada');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('maps an off toggle to the schema closed marker', async () => {
    const user = userEvent.setup();
    const { container } = renderStoreSettings();
    const sundayToggle = screen.getByRole('switch', {
      name: 'Aberto: Domingo',
    });
    const closedMarker = container.querySelector<HTMLInputElement>(
      'input[name="closed_0"]',
    );

    expect(sundayToggle.getAttribute('aria-checked')).toBe('false');
    expect(closedMarker?.value).toBe('on');
    expect(container.querySelector('input[name="opens_at_0"]')).toBeNull();

    await user.click(sundayToggle);

    expect(sundayToggle.getAttribute('aria-checked')).toBe('true');
    expect(closedMarker?.value).toBe('');
    expect(screen.getByLabelText('Domingo · Abre').getAttribute('type')).toBe(
      'time',
    );

    await user.click(sundayToggle);

    expect(sundayToggle.getAttribute('aria-checked')).toBe('false');
    expect(closedMarker?.value).toBe('on');
    expect(container.querySelector('input[name="opens_at_0"]')).toBeNull();
  });

  it('hides the save footer and disables fields for read-only users', () => {
    renderStoreSettings(false);

    expect(
      screen.queryByRole('button', { name: 'Salvar alterações' }),
    ).toBeNull();
    expect(
      (screen.getByLabelText(/Nome da loja/) as HTMLInputElement).disabled,
    ).toBe(true);
    expect(
      (
        screen.getByRole('switch', {
          name: 'Aberto: Segunda-feira',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(
      screen.queryByRole('button', { name: 'Adicionar feriado' }),
    ).toBeNull();
  });

  it('keeps holiday management in its own immediate-action form', () => {
    renderStoreSettings();

    const storeName = screen.getByLabelText(/Nome da loja/);
    const holidayDate = screen.getByLabelText(/Data/);

    expect(storeName.closest('form')).not.toBe(holidayDate.closest('form'));
    expect(
      screen.getByRole('button', { name: 'Adicionar feriado' }),
    ).toBeTruthy();
  });
});
