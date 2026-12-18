'use client';

import { startTransition, useActionState, useEffect, useRef } from 'react';
import type { FormEvent } from 'react';
import type { FormActionState } from '@/lib/forms';

type FormAction = (
  previousState: FormActionState,
  formData: FormData,
) => Promise<FormActionState>;

type FormActionOptions = {
  resetOnSuccess?: boolean;
};

export function useFormAction(
  action: FormAction,
  options: FormActionOptions = {},
) {
  const [state, formAction, pending] = useActionState(action, null);
  const formRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    if (options.resetOnSuccess && state?.ok) {
      formRef.current?.reset();
      formRef.current = null;
    }
  }, [options.resetOnSuccess, state]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);

    if (options.resetOnSuccess) {
      formRef.current = form;
    }

    startTransition(() => formAction(formData));
  }

  return [state, onSubmit, pending] as const;
}
