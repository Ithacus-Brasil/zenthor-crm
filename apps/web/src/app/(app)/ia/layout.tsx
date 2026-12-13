import type { ReactNode } from 'react';
import { requireAccess } from '@/lib/auth/require-access';
import { loadAiSettingsData } from '@/lib/ai/data';
import { AiLayoutClient } from './layout-client';

export default async function AiLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  await requireAccess('/ia');
  const { settings } = await loadAiSettingsData();

  return <AiLayoutClient enabled={settings.enabled}>{children}</AiLayoutClient>;
}
