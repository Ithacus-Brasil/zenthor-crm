'use client';

import { useActionToast } from '@/lib/hooks/use-action-toast';
import type { FormActionState } from '@/lib/forms';

export function SettingsActionMessage({
  state,
  successMessage,
}: {
  state: FormActionState;
  successMessage: string;
}) {
  useActionToast(state, successMessage);
  return null;
}
