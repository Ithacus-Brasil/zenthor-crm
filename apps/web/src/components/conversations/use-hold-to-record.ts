'use client';

import {
  useCallback,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';

/** Finger travel, in CSS pixels, that cancels a held recording (slide left). */
export const HOLD_CANCEL_DISTANCE = 120;
/** Finger travel, in CSS pixels, that locks a held recording (slide up). */
export const HOLD_LOCK_DISTANCE = 80;
/** A press shorter than this is treated as a tap, not a recording. */
export const HOLD_MIN_MS = 400;
/** Clicks that land this soon after a touch gesture belong to that gesture. */
const GESTURE_CLICK_GRACE_MS = 600;

export type HoldGesture = {
  /** Horizontal travel, 0 or negative (left). */
  dx: number;
  /** Vertical travel, 0 or negative (up). */
  dy: number;
};

type HoldToRecordOptions = {
  disabled: boolean;
  /** Mouse click or keyboard press: start a recording that is already locked. */
  onClickStart: () => void;
  onHoldStart: () => void;
  onLock: () => void;
  onRelease: () => void;
  onSlideCancel: () => void;
  onTooShort: () => void;
};

function vibrate(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // Haptics are a nicety; some browsers throw outside a user gesture.
  }
}

/**
 * WhatsApp-style hold-to-record on touch screens: press and hold the mic to
 * record, release to send, slide left to cancel, slide up to lock. Only one
 * axis moves at a time, like WhatsApp. A mouse click or keyboard press skips
 * the gesture and starts a locked recording instead.
 */
export function useHoldToRecord({
  disabled,
  onClickStart,
  onHoldStart,
  onLock,
  onRelease,
  onSlideCancel,
  onTooShort,
}: HoldToRecordOptions) {
  const [gesture, setGesture] = useState<HoldGesture | null>(null);
  const startRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    at: number;
  } | null>(null);
  const gestureEndedAtRef = useRef(0);

  const finish = useCallback(
    (target: Element | null, pointerId: number | undefined) => {
      startRef.current = null;
      gestureEndedAtRef.current = Date.now();
      setGesture(null);
      if (
        target &&
        pointerId !== undefined &&
        'releasePointerCapture' in target &&
        typeof target.releasePointerCapture === 'function'
      ) {
        try {
          target.releasePointerCapture(pointerId);
        } catch {
          // The capture may already be gone (element re-rendered).
        }
      }
    },
    [],
  );

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (disabled || event.pointerType === 'mouse' || event.button > 0) return;
      // Keep the keyboard open and stop the long-press menu or text selection.
      event.preventDefault();
      try {
        event.currentTarget.setPointerCapture?.(event.pointerId);
      } catch {
        // Older WebViews: the gesture still works while the finger stays on it.
      }
      startRef.current = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        at: Date.now(),
      };
      setGesture({ dx: 0, dy: 0 });
      vibrate(12);
      onHoldStart();
    },
    [disabled, onHoldStart],
  );

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      const start = startRef.current;
      if (!start || start.pointerId !== event.pointerId) return;

      const left = Math.min(0, event.clientX - start.x);
      const up = Math.min(0, event.clientY - start.y);

      if (up <= -HOLD_LOCK_DISTANCE && -up >= -left) {
        finish(event.currentTarget, event.pointerId);
        vibrate(20);
        onLock();
        return;
      }
      if (left <= -HOLD_CANCEL_DISTANCE && -left > -up) {
        finish(event.currentTarget, event.pointerId);
        vibrate([10, 40, 10]);
        onSlideCancel();
        return;
      }

      setGesture(-up > -left ? { dx: 0, dy: up } : { dx: left, dy: 0 });
    },
    [finish, onLock, onSlideCancel],
  );

  const onPointerUp = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      const start = startRef.current;
      if (!start || start.pointerId !== event.pointerId) return;

      const heldMs = Date.now() - start.at;
      finish(event.currentTarget, event.pointerId);
      if (heldMs < HOLD_MIN_MS) onTooShort();
      else onRelease();
    },
    [finish, onRelease, onTooShort],
  );

  const onPointerCancel = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      const start = startRef.current;
      if (!start || start.pointerId !== event.pointerId) return;
      finish(event.currentTarget, event.pointerId);
      onSlideCancel();
    },
    [finish, onSlideCancel],
  );

  /** True for the synthetic click a touch gesture leaves behind. */
  const isGestureClick = useCallback(
    () =>
      startRef.current !== null ||
      Date.now() - gestureEndedAtRef.current < GESTURE_CLICK_GRACE_MS,
    [],
  );

  const onClick = useCallback(
    (event: ReactMouseEvent<HTMLButtonElement>) => {
      if (isGestureClick()) {
        event.preventDefault();
        return;
      }
      onClickStart();
    },
    [isGestureClick, onClickStart],
  );

  const onContextMenu = useCallback(
    (event: ReactMouseEvent<HTMLButtonElement>) => event.preventDefault(),
    [],
  );

  return {
    gesture,
    isGestureClick,
    handlers: {
      onClick,
      onContextMenu,
      onPointerCancel,
      onPointerDown,
      onPointerMove,
      onPointerUp,
    },
  };
}
