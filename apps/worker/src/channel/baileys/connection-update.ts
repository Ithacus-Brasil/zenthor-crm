import {
  DisconnectReason,
  type ConnectionState as BaileysConnectionState,
} from '@whiskeysockets/baileys';
import type { ConnectionState } from '../types.js';

export type ConnectionUpdateResult = {
  status: ConnectionState;
  qr?: string;
  shouldReconnect: boolean;
  clearAuth: boolean;
};

export type ConnectionUpdateContext = {
  isRegistered: boolean;
  currentStatus: ConnectionState;
};

type BaileysConnectionUpdate = Partial<BaileysConnectionState>;

export function mapConnectionUpdate(
  update: BaileysConnectionUpdate,
  ctx: ConnectionUpdateContext,
): ConnectionUpdateResult {
  if (update.qr) {
    return {
      status: 'qr_pending',
      qr: update.qr,
      shouldReconnect: false,
      clearAuth: false,
    };
  }

  if (update.connection === 'open') {
    return {
      status: 'connected',
      shouldReconnect: false,
      clearAuth: false,
    };
  }

  if (update.connection === 'close') {
    const error = update.lastDisconnect?.error as
      { output?: { statusCode?: number }; statusCode?: number } | undefined;
    const statusCode = error?.output?.statusCode ?? error?.statusCode;

    if (statusCode === DisconnectReason.loggedOut) {
      return {
        status: 'logged_out',
        shouldReconnect: false,
        clearAuth: true,
      };
    }

    if (!ctx.isRegistered) {
      return {
        status: 'disconnected',
        shouldReconnect: false,
        clearAuth: false,
      };
    }

    return {
      status: 'connecting',
      shouldReconnect: true,
      clearAuth: false,
    };
  }

  return {
    status:
      update.connection === 'connecting' ? 'connecting' : ctx.currentStatus,
    shouldReconnect: false,
    clearAuth: false,
  };
}
