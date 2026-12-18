'use client';

import { useEffect, useRef } from 'react';
import { notify } from '@/lib/notify';
import type { FormActionState } from '@/lib/forms';

export function useActionToast(state: FormActionState, successMessage: string) {
  const handledState = useRef<FormActionState>(null);

  useEffect(() => {
    if (!state || handledState.current === state) return;

    handledState.current = state;

    if (state.ok) {
      notify.success(successMessage);
    } else if (state.error) {
      notify.error(state.error);
    }
  }, [state, successMessage]);
}
