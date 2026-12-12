import type { FormActionState } from '@/lib/forms';

export function SettingsActionMessage({
  state,
  successMessage,
}: {
  state: FormActionState;
  successMessage: string;
}) {
  if (state?.ok) {
    return (
      <p aria-live="polite" className="text-sm text-marinho">
        {successMessage}
      </p>
    );
  }

  if (state?.error) {
    return (
      <p aria-live="polite" className="text-sm text-alerta bg-alerta/8">
        {state.error}
      </p>
    );
  }

  return null;
}
