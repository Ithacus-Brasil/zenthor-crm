import { describe, expect, it } from 'vitest';
import { channelStatusLabel } from './channel-status';
import { ptBR } from './pt-BR';

describe('channelStatusLabel', () => {
  it('returns the localized label and tone for every channel state', () => {
    expect(channelStatusLabel('connected')).toEqual({
      label: ptBR.shell.whatsappConnected,
      tone: 'green',
    });
    expect(channelStatusLabel('qr_pending')).toEqual({
      label: 'Aguardando QR',
      tone: 'amber',
    });
    expect(channelStatusLabel('connecting')).toEqual({
      label: 'Conectando…',
      tone: 'amber',
    });
    expect(channelStatusLabel('disconnected')).toEqual({
      label: 'WhatsApp desconectado',
      tone: 'red',
    });
    expect(channelStatusLabel('logged_out')).toEqual({
      label: 'Sessão encerrada',
      tone: 'red',
    });
  });

  it('falls back to the disconnected label for unknown values', () => {
    expect(channelStatusLabel('unknown')).toEqual({
      label: ptBR.shell.whatsappDisconnected,
      tone: 'red',
    });
  });
});
