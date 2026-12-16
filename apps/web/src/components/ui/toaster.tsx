'use client';

import type { CSSProperties } from 'react';
import { Toaster as SonnerToaster } from 'sonner';

function Toaster() {
  return (
    <SonnerToaster
      position="bottom-right"
      duration={4000}
      theme="light"
      style={{ '--width': '360px' } as CSSProperties}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            'flex w-full items-center gap-2 rounded-card border border-fio bg-branco p-4 shadow-floating',
          content: 'flex min-w-0 flex-1 flex-col gap-0.5',
          title: 'text-sm font-semibold leading-5 text-marinho',
          description: 'text-section-subtitle text-texto2',
          success: 'border-l-4 border-l-verde',
          error: 'border-l-4 border-l-alerta',
        },
      }}
    />
  );
}

export { Toaster };
