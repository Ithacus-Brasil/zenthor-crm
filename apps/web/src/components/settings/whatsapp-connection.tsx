'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import { formatDateTimeBR } from '@zenthor/core';
import { Button } from '@/components/ui/button';
import { channelStatusLabel } from '@/lib/i18n/channel-status';
import { ptBR } from '@/lib/i18n/pt-BR';
import { createClient } from '@/lib/supabase/client';
import {
  connectChannelAction,
  logoutChannelAction,
  reconnectChannelAction,
} from '@/app/(app)/configuracoes/whatsapp/actions';

type WhatsappConnectionProps = {
  channelId: string;
  status: string;
  phone: string | null;
  qrCode: string | null;
  qrExpiresAt: string | null;
  lastConnectedAt: string | null;
  lastError: string | null;
};

const toneClasses = {
  green: 'border-green-200 bg-green-50 text-green-800',
  amber: 'border-amber-200 bg-amber-50 text-amber-800',
  red: 'border-red-200 bg-red-50 text-red-800',
};

export function WhatsappConnection({
  channelId,
  status,
  phone,
  qrCode,
  qrExpiresAt,
  lastConnectedAt,
  lastError,
}: WhatsappConnectionProps) {
  const router = useRouter();
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState(false);
  const statusLabel = channelStatusLabel(status);
  const connectDisabled = ['connected', 'connecting', 'qr_pending'].includes(
    status,
  );
  const disconnectDisabled = ['disconnected', 'logged_out'].includes(status);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`whatsapp-channel-${channelId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'channels',
          filter: `id=eq.${channelId}`,
        },
        () => router.refresh(),
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [channelId, router]);

  useEffect(() => {
    if (status !== 'qr_pending' && status !== 'connecting') return;
    const timer = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(timer);
  }, [router, status]);

  useEffect(() => {
    let active = true;
    if (!qrCode || status !== 'qr_pending') {
      setQrDataUrl(null);
      setQrError(false);
      return;
    }

    void QRCode.toDataURL(qrCode, { margin: 1, width: 256 })
      .then((dataUrl) => {
        if (active) {
          setQrDataUrl(dataUrl);
          setQrError(false);
        }
      })
      .catch(() => {
        if (active) setQrError(true);
      });

    return () => {
      active = false;
    };
  }, [qrCode, status]);

  const qrIsCurrent =
    qrExpiresAt !== null && Date.parse(qrExpiresAt) > Date.now();

  return (
    <section className="space-y-6 rounded-lg border border-neutral-200 bg-white p-5">
      <div className="flex flex-wrap items-center gap-3">
        <span
          className={`inline-flex rounded-full border px-3 py-1 text-sm font-medium ${toneClasses[statusLabel.tone]}`}
        >
          {statusLabel.label}
        </span>
      </div>

      <dl className="grid gap-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-neutral-500">{ptBR.settings.whatsapp.phone}</dt>
          <dd className="mt-1 font-medium text-neutral-900">
            {phone ?? ptBR.settings.whatsapp.noPhone}
          </dd>
        </div>
        <div>
          <dt className="text-neutral-500">
            {ptBR.settings.whatsapp.lastConnected}
          </dt>
          <dd className="mt-1 font-medium text-neutral-900">
            {lastConnectedAt
              ? formatDateTimeBR(lastConnectedAt)
              : ptBR.settings.whatsapp.neverConnected}
          </dd>
        </div>
      </dl>

      {lastError ? (
        <p className="rounded-md bg-red-50 p-3 text-sm text-red-800">
          <span className="font-medium">
            {ptBR.settings.whatsapp.lastError}:{' '}
          </span>
          {lastError}
        </p>
      ) : null}

      {status === 'qr_pending' && qrCode && qrIsCurrent ? (
        <div className="space-y-2">
          {qrDataUrl ? (
            <Image
              alt="QR code para conectar o WhatsApp"
              className="h-64 w-64 border border-neutral-200"
              height={256}
              src={qrDataUrl}
              unoptimized
              width={256}
            />
          ) : qrError ? (
            <p className="text-sm text-red-700">
              {ptBR.settings.whatsapp.loadError}
            </p>
          ) : null}
          <p className="text-sm text-neutral-600">
            {ptBR.settings.whatsapp.qrExpires}
          </p>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-3">
        <form action={connectChannelAction.bind(null, channelId)}>
          <Button disabled={connectDisabled} type="submit">
            {ptBR.settings.whatsapp.connect}
          </Button>
        </form>
        <form action={reconnectChannelAction.bind(null, channelId)}>
          <Button type="submit" variant="outline">
            {ptBR.settings.whatsapp.reconnect}
          </Button>
        </form>
        <form
          action={logoutChannelAction.bind(null, channelId)}
          onSubmit={(event) => {
            if (!window.confirm(ptBR.settings.whatsapp.logoutConfirmation)) {
              event.preventDefault();
            }
          }}
        >
          <Button disabled={disconnectDisabled} type="submit" variant="outline">
            {ptBR.settings.whatsapp.disconnect}
          </Button>
        </form>
      </div>

      <p className="text-sm text-neutral-600">{ptBR.settings.whatsapp.help}</p>
    </section>
  );
}
