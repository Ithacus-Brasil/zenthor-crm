import type { ReactNode } from 'react';
import { requireAccess } from '@/lib/auth/require-access';
import { AiLayoutClient } from './layout-client';

export default async function AiLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  await requireAccess('/ia');

  return <AiLayoutClient>{children}</AiLayoutClient>;
}
