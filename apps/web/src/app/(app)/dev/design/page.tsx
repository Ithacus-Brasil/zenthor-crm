import { notFound } from 'next/navigation';
import { DesignTokensPreview } from '@/components/dev/design-tokens-preview';

export default function DesignPage() {
  if (process.env.APP_ENV === 'production') notFound();

  return <DesignTokensPreview />;
}
