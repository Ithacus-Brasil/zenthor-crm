'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { channelStatusLabel } from '@/lib/i18n/channel-status';
import { ptBR } from '@/lib/i18n/pt-BR';

type WhatsappStatusBadgeProps = {
  canManageWhatsapp: boolean;
};

type StatusResponse = {
  status: string;
  lastConnectedAt: string | null;
};

const toneClasses = {
  green: 'border-green-200 bg-green-50 text-green-800',
  amber: 'border-amber-200 bg-amber-50 text-amber-800',
  red: 'border-red-200 bg-red-50 text-red-800',
};

export function WhatsappStatusBadge({
  canManageWhatsapp,
}: WhatsappStatusBadgeProps) {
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

  const label = channelStatusLabel(status);
  const badge = (
    <span
      aria-live="polite"
      className={`inline-flex rounded-full border px-3 py-1 text-xs font-medium ${toneClasses[label.tone]}`}
    >
      {label.label}
    </span>
  );

  return canManageWhatsapp ? (
    <Link
      aria-label={`${label.label}. ${ptBR.shell.whatsappSettingsLink}`}
      className="rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900"
      href="/configuracoes/whatsapp"
    >
      {badge}
    </Link>
  ) : (
    badge
  );
}
