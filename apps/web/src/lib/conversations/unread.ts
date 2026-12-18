export const conversationReadBottomThresholdPx = 80;

export function shouldMarkConversationRead(
  distanceFromBottom: number,
  visibilityState: DocumentVisibilityState,
) {
  return (
    distanceFromBottom <= conversationReadBottomThresholdPx &&
    visibilityState === 'visible'
  );
}
