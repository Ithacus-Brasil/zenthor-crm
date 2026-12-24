'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { updateAiSettingsAction } from '@/app/(app)/ia/actions';
import { AiPageFooter, AiPageHeader } from '@/components/ai/ai-page-header';
import type { AiSettingsSection } from '@/lib/ai/schemas';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';

type AiSettingsShellProps = {
  children: ReactNode;
  description: string;
  dirty?: boolean;
  enabled: boolean;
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
  onSave,
  saving = false,
  title,
  updatedLabel,
}: AiSettingsShellProps) {
  return (
    <div className="w-full max-w-form-ai space-y-4">
      <AiPageHeader
        description={description}
        dirty={dirty}
        enabled={enabled}
        onSave={onSave}
        saving={saving}
        title={title}
      />
      {children}
      <AiPageFooter
        dirty={dirty}
        onSave={onSave}
        saving={saving}
        text={updatedLabel}
      />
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
  const [pending, startTransition] = useTransition();
  const dirty = JSON.stringify(values) !== JSON.stringify(savedValues);

  function save() {
    const submittedValues = values;
    startTransition(() => {
      void updateAiSettingsAction(section, submittedValues)
        .then((result) => {
          if ('error' in result) {
            notify.error(result.error);
            return;
          }
          setSavedValues(submittedValues);
          notify.success(ptBR.aiSettings.common.saveSuccess);
          router.refresh();
        })
        .catch(() => notify.error(ptBR.aiSettings.common.saveError));
    });
  }

  return {
    dirty,
    save,
    saving: pending,
    setValues,
    values,
  };
}
