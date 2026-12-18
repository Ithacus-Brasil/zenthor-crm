import { describe, expect, it } from 'vitest';
import { DisconnectReason } from '@whiskeysockets/baileys';
import { mapConnectionUpdate } from './connection-update.js';

const context = {
  isRegistered: true,
  currentStatus: 'connecting' as const,
};

describe('mapConnectionUpdate', () => {
  it('maps a QR code to qr_pending', () => {
    expect(mapConnectionUpdate({ qr: 'qr-token' }, context)).toEqual({
      status: 'qr_pending',
      qr: 'qr-token',
      shouldReconnect: false,
      reconnectImmediately: false,
      clearAuth: false,
    });
  });

  it('maps an open connection to connected', () => {
    expect(mapConnectionUpdate({ connection: 'open' }, context)).toEqual({
      status: 'connected',
      shouldReconnect: false,
      reconnectImmediately: false,
      clearAuth: false,
    });
  });

  it('clears auth and does not reconnect after logged out', () => {
    expect(
      mapConnectionUpdate(
        {
          connection: 'close',
          lastDisconnect: {
            error: {
              output: { statusCode: DisconnectReason.loggedOut },
            } as unknown as Error,
            date: new Date(),
          },
        },
        context,
      ),
    ).toEqual({
      status: 'logged_out',
      shouldReconnect: false,
      reconnectImmediately: false,
      clearAuth: true,
    });
  });

  it('reconnects immediately after restartRequired before registration', () => {
    expect(
      mapConnectionUpdate(
        {
          connection: 'close',
          lastDisconnect: {
            error: {
              output: { statusCode: DisconnectReason.restartRequired },
            } as unknown as Error,
            date: new Date(),
          },
        },
        {
          ...context,
          isRegistered: false,
        },
      ),
    ).toEqual({
      status: 'connecting',
      shouldReconnect: true,
      reconnectImmediately: true,
      clearAuth: false,
    });
  });

  it('does not reconnect after a QR timeout before registration', () => {
    expect(
      mapConnectionUpdate(
        {
          connection: 'close',
          lastDisconnect: {
            error: { output: { statusCode: 408 } } as unknown as Error,
            date: new Date(),
          },
        },
        {
          ...context,
          isRegistered: false,
        },
      ),
    ).toEqual({
      status: 'disconnected',
      shouldReconnect: false,
      reconnectImmediately: false,
      clearAuth: false,
    });
  });

  it('reconnects after a disconnect for a registered session', () => {
    expect(mapConnectionUpdate({ connection: 'close' }, context)).toEqual({
      status: 'connecting',
      shouldReconnect: true,
      reconnectImmediately: false,
      clearAuth: false,
    });
  });

  it('reconnects after other disconnects for a registered session', () => {
    expect(
      mapConnectionUpdate(
        {
          connection: 'close',
          lastDisconnect: {
            error: { output: { statusCode: 500 } } as unknown as Error,
            date: new Date(),
          },
        },
        context,
      ),
    ).toEqual({
      status: 'connecting',
      shouldReconnect: true,
      reconnectImmediately: false,
      clearAuth: false,
    });
  });
});
