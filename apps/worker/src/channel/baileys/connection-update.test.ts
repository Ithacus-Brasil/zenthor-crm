import { describe, expect, it } from 'vitest';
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
      clearAuth: false,
    });
  });

  it('maps an open connection to connected', () => {
    expect(mapConnectionUpdate({ connection: 'open' }, context)).toEqual({
      status: 'connected',
      shouldReconnect: false,
      clearAuth: false,
    });
  });

  it('clears auth and does not reconnect after logged out', () => {
    expect(
      mapConnectionUpdate(
        {
          connection: 'close',
          lastDisconnect: {
            error: { output: { statusCode: 401 } } as unknown as Error,
            date: new Date(),
          },
        },
        context,
      ),
    ).toEqual({
      status: 'logged_out',
      shouldReconnect: false,
      clearAuth: true,
    });
  });

  it('does not reconnect when a session is not registered', () => {
    expect(
      mapConnectionUpdate(
        { connection: 'close' },
        {
          ...context,
          isRegistered: false,
        },
      ),
    ).toEqual({
      status: 'disconnected',
      shouldReconnect: false,
      clearAuth: false,
    });
  });

  it('reconnects after other disconnects', () => {
    expect(mapConnectionUpdate({ connection: 'close' }, context)).toEqual({
      status: 'connecting',
      shouldReconnect: true,
      clearAuth: false,
    });
  });
});
