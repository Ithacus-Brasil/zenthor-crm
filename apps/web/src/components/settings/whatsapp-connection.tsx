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
  const [commandPollingUntil, setCommandPollingUntil] = useState<number | null>(
    null,
  );
  const statusLabel = channelStatusLabel(status);
  const connectDisabled = ['connected', 'connecting', 'qr_pending'].includes(
    status,
  );
  const disconnectDisabled = ['disconnected', 'logged_out'].includes(status);

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    const subscribe = async () => {
      const { data, error } = await supabase.auth.getSession();
      if (!active) return;
      if (error) {
        if (process.env.NODE_ENV === 'development') {
          console.error('Unable to get session for WhatsApp Realtime', error);
        }
        return;
      }
      if (!data.session?.access_token) {
        if (process.env.NODE_ENV === 'development') {
          console.error('No session available for WhatsApp Realtime');
        }
        return;
      }

      supabase.realtime.setAuth(data.session.access_token);
      channel = supabase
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
        .subscribe((status, subscribeError) => {
          if (
            process.env.NODE_ENV === 'development' &&
            (subscribeError ||
              status === 'CHANNEL_ERROR' ||
              status === 'TIMED_OUT')
          ) {
            console.error('WhatsApp Realtime subscription failed', {
              status,
              error: subscribeError,
            });
          }
        });
    };

    void subscribe().catch((error: unknown) => {
      if (process.env.NODE_ENV === 'development') {
        console.error('Unable to subscribe to WhatsApp Realtime', error);
      }
    });

    return () => {
      active = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [channelId, router]);

  useEffect(() => {
    const statusRequiresPolling =
      status === 'qr_pending' || status === 'connecting';
    const commandPolling =
      commandPollingUntil !== null && commandPollingUntil > Date.now();
    if (!statusRequiresPolling && !commandPolling) return;

    const timer = setInterval(
      () => {
        if (commandPollingUntil !== null && Date.now() >= commandPollingUntil) {
          setCommandPollingUntil(null);
          if (!statusRequiresPolling) return;
        }
        router.refresh();
      },
      commandPolling ? 2000 : 5000,
    );
    return () => clearInterval(timer);
  }, [commandPollingUntil, router, status]);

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
  const startPollingAfterSuccess = async (
    action: typeof connectChannelAction,
    formData: FormData,
  ) => {
    await action(channelId, formData);
    setCommandPollingUntil(Date.now() + 60_000);
  };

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
        <form
          action={(formData) =>
            startPollingAfterSuccess(connectChannelAction, formData)
          }
        >
          <Button disabled={connectDisabled} type="submit">
            {ptBR.settings.whatsapp.connect}
          </Button>
        </form>
        <form
          action={(formData) =>
            startPollingAfterSuccess(reconnectChannelAction, formData)
          }
        >
          <Button type="submit" variant="outline">
            {ptBR.settings.whatsapp.reconnect}
          </Button>
        </form>
        <form
          action={(formData) =>
            startPollingAfterSuccess(logoutChannelAction, formData)
          }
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
