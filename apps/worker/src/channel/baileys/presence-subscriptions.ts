const PRESENCE_SUBSCRIPTION_WINDOW_MS = 10 * 60_000;

export function createPresenceSubscriptionThrottle(
  subscribe: (chatId: string) => Promise<void>,
  options: {
    now?: () => number;
    onError?: (error: unknown, chatId: string) => void;
  } = {},
) {
  const now = options.now ?? Date.now;
  const subscribedAt = new Map<string, number>();

  return (chatId: string) => {
    const currentTime = now();
    const previousSubscription = subscribedAt.get(chatId);
    if (
      previousSubscription !== undefined &&
      currentTime - previousSubscription < PRESENCE_SUBSCRIPTION_WINDOW_MS
    ) {
      return;
    }

    for (const [subscribedChatId, timestamp] of subscribedAt) {
      if (currentTime - timestamp >= PRESENCE_SUBSCRIPTION_WINDOW_MS) {
        subscribedAt.delete(subscribedChatId);
      }
    }

    subscribedAt.set(chatId, currentTime);
    void subscribe(chatId).catch((error: unknown) => {
      options.onError?.(error, chatId);
    });
  };
}
