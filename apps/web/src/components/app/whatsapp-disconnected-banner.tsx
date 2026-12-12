'use client';

import Link from 'next/link';
import { CircleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ptBR } from '@/lib/i18n/pt-BR';

type WhatsappDisconnectedBannerProps = {
  canManageWhatsapp: boolean;
};

type StatusResponse = {
  status: string;
  lastConnectedAt: string | null;
};

export function WhatsappDisconnectedBanner({
  canManageWhatsapp,
}: WhatsappDisconnectedBannerProps) {
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const refreshStatus = async () => {
      try {
        const response = await fetch('/api/whatsapp/status', {
          cache: 'no-store',
        });
        if (!response.ok) return;
        const result = (await response.json()) as StatusResponse;
        if (active) setStatus(result.status);
      } catch {
        if (active) setStatus(null);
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

  return (
    <div className="mb-6 flex w-full shrink-0 items-center gap-3 rounded-control bg-alerta/8 px-4 py-3 text-sm text-alerta">
      <CircleAlert aria-hidden="true" size={18} strokeWidth={2} />
      <span role="status">{ptBR.shell.whatsappDisconnectedMessage}</span>
      {canManageWhatsapp ? (
        <Link
          className="ml-auto shrink-0 font-medium underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marinho"
          href="/ajustes/whatsapp"
        >
          {ptBR.shell.reconnect}
        </Link>
      ) : null}
    </div>
  );
}
