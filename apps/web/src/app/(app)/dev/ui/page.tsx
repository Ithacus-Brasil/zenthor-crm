import { notFound } from 'next/navigation';
import { DesignTokensPreview } from '@/components/dev/design-tokens-preview';
import { requireAccess } from '@/lib/auth/require-access';
import { canAccessSettingsTab } from '@/lib/settings/navigation';

export default async function UiGalleryPage() {
  if (process.env.APP_ENV === 'production') notFound();

  const user = await requireAccess('/ajustes');
  if (!canAccessSettingsTab('/ajustes/usuarios', user.permissions)) {
    notFound();
  }

  return <DesignTokensPreview />;
}
