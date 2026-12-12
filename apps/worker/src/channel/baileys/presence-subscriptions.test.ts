import { describe, expect, it, vi } from 'vitest';
import { createPresenceSubscriptionThrottle } from './presence-subscriptions.js';

describe('createPresenceSubscriptionThrottle', () => {
  it('subscribes once per chat during each ten-minute window', () => {
    let currentTime = 1_000;
    const subscribe = vi.fn().mockResolvedValue(undefined);
    const subscribeToPresence = createPresenceSubscriptionThrottle(subscribe, {
      now: () => currentTime,
    });

    subscribeToPresence('contact-a@s.whatsapp.net');
    subscribeToPresence('contact-a@s.whatsapp.net');
    subscribeToPresence('contact-b@s.whatsapp.net');

    expect(subscribe).toHaveBeenCalledTimes(2);
    expect(subscribe).toHaveBeenNthCalledWith(1, 'contact-a@s.whatsapp.net');
    expect(subscribe).toHaveBeenNthCalledWith(2, 'contact-b@s.whatsapp.net');

    currentTime += 10 * 60_000;
    subscribeToPresence('contact-a@s.whatsapp.net');

    expect(subscribe).toHaveBeenCalledTimes(3);
    expect(subscribe).toHaveBeenLastCalledWith('contact-a@s.whatsapp.net');
  });

  it('reports failed subscriptions without throwing from the event handler', async () => {
    const error = new Error('offline');
    const subscribe = vi.fn().mockRejectedValue(error);
    const onError = vi.fn();
    const subscribeToPresence = createPresenceSubscriptionThrottle(subscribe, {
      onError,
    });

    expect(() => subscribeToPresence('contact@s.whatsapp.net')).not.toThrow();
    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(error));
    expect(onError).toHaveBeenCalledTimes(1);
  });
});
