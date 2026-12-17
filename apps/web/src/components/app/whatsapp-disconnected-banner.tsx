'use client';

import Link from 'next/link';
import { CircleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { ptBR } from '@/lib/i18n/pt-BR';

type WhatsappDisconnectedBannerProps = {
  canManageWhatsapp: boolean;
  initialStatus: string;
};

type StatusResponse = {
  status: string;
  lastConnectedAt: string | null;
};

export function WhatsappDisconnectedBanner({
  canManageWhatsapp,
  initialStatus,
}: WhatsappDisconnectedBannerProps) {
  const pathname = usePathname();
  const [status, setStatus] = useState(initialStatus);

  useEffect(() => {
    let active = true;

    const refreshStatus = async () => {
      try {
        const response = await fetch('/api/whatsapp/status', {
          cache: 'no-store',
        });
        if (!response.ok) return;
        const result = (await response.json()) as StatusResponse;
        if (active) {
          setStatus(
            typeof result.status === 'string' ? result.status : 'disconnected',
          );
        }
      } catch {
        return;
      }
    };

    void refreshStatus();
    const timer = setInterval(() => void refreshStatus(), 30_000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  if (status === 'connected') return null;

  if (
    pathname === '/ajustes/whatsapp' ||
    pathname.startsWith('/ajustes/whatsapp/')
  ) {
    return (
      <div
        aria-hidden="true"
        className="h-10 w-full shrink-0 bg-fundo"
        data-slot="whatsapp-banner-spacer"
      />
    );
  }

  return (
    <div
      className="flex h-10 w-full shrink-0 items-center gap-2 border-b border-alerta-borda bg-alerta-fundo px-8 text-alerta"
      data-slot="whatsapp-banner"
      role="status"
    >
      <CircleAlert
        aria-hidden="true"
        className="shrink-0 text-alerta"
        size={16}
      />
      <span className="text-label text-alerta">
        {ptBR.shell.whatsappDisconnectedMessage}
      </span>
      {canManageWhatsapp ? (
        <Button
          asChild
          className="ml-auto shrink-0"
          size="sm"
          variant="secondary"
        >
          <Link href="/ajustes/whatsapp">{ptBR.shell.reconnect}</Link>
        </Button>
      ) : (
        <span className="ml-auto shrink-0 text-label text-alerta">
          Avise um administrador
        </span>
      )}
    </div>
  );
}
