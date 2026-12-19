'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { PageContainer } from '@/components/app/page-container';

// The WhatsApp status page follows the Figma frame and uses the full content
// width; every other settings page is a form or list capped at 960px.
const fullWidthRoutes = new Set(['/ajustes/whatsapp']);

export function SettingsPageContainer({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    // Inline-size container: `settings-footer-bleed` sizes the sticky form
    // footer from this full-width box (scrollbar excluded).
    <div className="@container">
      <PageContainer width={fullWidthRoutes.has(pathname) ? 'full' : 'form'}>
        {children}
      </PageContainer>
    </div>
  );
}
