'use client';

import { startTransition, useActionState } from 'react';
import type { FormEvent } from 'react';
import type { SettingsActionState } from '@/app/(app)/configuracoes/actions';

type SettingsFormAction = (
  previousState: SettingsActionState,
  formData: FormData,
) => Promise<SettingsActionState>;

export function useSettingsFormAction(action: SettingsFormAction) {
  const [state, formAction, pending] = useActionState(action, null);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);

    startTransition(() => formAction(formData));
  }

  return [state, onSubmit, pending] as const;
}
