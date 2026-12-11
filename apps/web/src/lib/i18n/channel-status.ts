import { ptBR } from './pt-BR';

export type ChannelStatus =
  'disconnected' | 'qr_pending' | 'connecting' | 'connected' | 'logged_out';

export type ChannelStatusLabel = {
  label: string;
  tone: 'green' | 'amber' | 'red';
};

const statusLabels: Record<ChannelStatus, ChannelStatusLabel> = {
  connected: { label: ptBR.shell.whatsappConnected, tone: 'green' },
  qr_pending: { label: ptBR.shell.whatsappWaitingForQr, tone: 'amber' },
  connecting: { label: ptBR.shell.whatsappConnecting, tone: 'amber' },
  disconnected: { label: ptBR.shell.whatsappDisconnected, tone: 'red' },
  logged_out: { label: ptBR.shell.whatsappLoggedOut, tone: 'red' },
};

export function channelStatusLabel(
  status: string | null | undefined,
): ChannelStatusLabel {
  return status && Object.hasOwn(statusLabels, status)
    ? statusLabels[status as ChannelStatus]
    : statusLabels.disconnected;
}
