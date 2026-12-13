'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { updateAiSettingsAction } from '@/app/(app)/ia/actions';
import { AiPageFooter, AiPageHeader } from '@/components/ai/ai-page-header';
import { Card } from '@/components/ui/card';
import type { AiSettingsSection } from '@/lib/ai/schemas';

type AiSettingsShellProps = {
  children: ReactNode;
  description: string;
  dirty?: boolean;
  enabled: boolean;
  error?: string | null;
  onSave?: () => void;
  saving?: boolean;
  title: string;
  updatedLabel: string;
};

export function AiSettingsShell({
  children,
  description,
  dirty = false,
  enabled,
  error,
  onSave,
  saving = false,
  title,
  updatedLabel,
}: AiSettingsShellProps) {
  return (
    <div className="w-full max-w-[688px] space-y-6">
      <AiPageHeader
        description={description}
        dirty={dirty}
        enabled={enabled}
        onSave={onSave}
        saving={saving}
        title={title}
      />
      {error ? (
        <Card
          className="border-alerta/20 bg-alerta/8 p-4 text-[13px] text-alerta"
          role="alert"
        >
          {error}
        </Card>
      ) : null}
      {children}
      <AiPageFooter text={updatedLabel} />
    </div>
  );
}

export function useAiSettingsSave<T extends object>(
  section: AiSettingsSection,
  initialValues: T,
) {
  const router = useRouter();
  const [savedValues, setSavedValues] = useState(initialValues);
  const [values, setValues] = useState(initialValues);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const dirty = JSON.stringify(values) !== JSON.stringify(savedValues);

  function save() {
    const submittedValues = values;
    setError(null);
    startTransition(() => {
      void updateAiSettingsAction(section, submittedValues).then((result) => {
        if ('error' in result) {
          setError(result.error);
          return;
        }
        setSavedValues(submittedValues);
        router.refresh();
      });
    });
  }

  return {
    dirty,
    error,
    save,
    saving: pending,
    setError,
    setValues,
    values,
  };
}
