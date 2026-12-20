// @vitest-environment jsdom

import { cleanup, render, screen } from '@/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import {
  WhatsappHistoryImportStatus,
  formatReconnectsLast24h,
  whatsappAccountTypeLabel,
} from './whatsapp-channel-stats';

afterEach(() => {
  cleanup();
});

describe('whatsappAccountTypeLabel', () => {
  it('names the account type and falls back to plain WhatsApp', () => {
    expect(whatsappAccountTypeLabel('business')).toBe('WhatsApp Business');
    expect(whatsappAccountTypeLabel('personal')).toBe('WhatsApp pessoal');
    expect(whatsappAccountTypeLabel(null)).toBe('WhatsApp');
    expect(whatsappAccountTypeLabel(undefined)).toBe('WhatsApp');
  });
});

describe('formatReconnectsLast24h', () => {
  it('formats the count of automatic reconnections', () => {
    expect(formatReconnectsLast24h(0)).toBe('0');
    expect(formatReconnectsLast24h(1)).toBe('1 (automática)');
    expect(formatReconnectsLast24h(3)).toBe('3 (automáticas)');
    expect(formatReconnectsLast24h(1200)).toBe('1.200 (automáticas)');
  });

  it('shows a dash when the stats could not be loaded', () => {
    expect(formatReconnectsLast24h(null)).toBe('—');
    expect(formatReconnectsLast24h(undefined)).toBe('—');
  });
});

describe('WhatsappHistoryImportStatus', () => {
  it('keeps the fallback text without a progress bar before any sync starts', () => {
    render(
      <WhatsappHistoryImportStatus
        fallbackMeta="Nenhum histórico importado ainda."
        historySync={{ progress: null, startedAt: null, completedAt: null }}
      />,
    );

    expect(screen.getByText('Nenhum histórico importado ainda.')).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('keeps the fallback text when the stats are unavailable', () => {
    render(<WhatsappHistoryImportStatus fallbackMeta="—" historySync={null} />);

    expect(screen.getByText('—')).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('shows the progress while the import is running', () => {
    render(
      <WhatsappHistoryImportStatus
        fallbackMeta="unused"
        historySync={{
          progress: 42.6,
          startedAt: '2026-12-10T17:00:00.000Z',
          completedAt: null,
        }}
      />,
    );

    expect(
      screen
        .getByRole('progressbar', {
          name: 'Progresso da importação do histórico',
        })
        .getAttribute('aria-valuenow'),
    ).toBe('43');
    expect(
      screen.getByText(
        'Importando: 43%. Conversas antigas não entram no funil.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText('unused')).toBeNull();
  });

  it('treats a started import without progress as 0%', () => {
    render(
      <WhatsappHistoryImportStatus
        fallbackMeta="unused"
        historySync={{
          progress: null,
          startedAt: '2026-12-10T17:00:00.000Z',
          completedAt: null,
        }}
      />,
    );

    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe(
      '0',
    );
  });

  it('shows a full bar and the completion time once finished', () => {
    render(
      <WhatsappHistoryImportStatus
        fallbackMeta="unused"
        historySync={{
          progress: 97,
          startedAt: '2026-12-10T16:00:00.000Z',
          completedAt: '2026-12-10T17:20:00.000Z',
        }}
      />,
    );

    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe(
      '100',
    );
    expect(
      screen.getByText(
        'Concluída em 10/12/2026, 14:20. Conversas antigas não entram no funil.',
      ),
    ).toBeTruthy();
  });
});
