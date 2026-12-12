'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import { formatPhoneBR } from '@zenthor/core';
import { Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { channelStatusLabel } from '@/lib/i18n/channel-status';
import { ptBR } from '@/lib/i18n/pt-BR';
import { createClient } from '@/lib/supabase/client';
import {
  connectChannelAction,
  logoutChannelAction,
  switchChannelNumberAction,
} from '@/app/(app)/ajustes/whatsapp/actions';

type WhatsappConnectionProps = {
  channelId: string;
  channelLabel: string;
  status: string;
  phone: string | null;
  qrCode: string | null;
  qrExpiresAt: string | null;
  lastError: string | null;
};

const toneDotClasses = {
  green: 'bg-verde',
  amber: 'bg-atencao',
  red: 'bg-alerta',
};

export function WhatsappConnection({
  channelId,
  channelLabel,
  status,
  phone,
  qrCode,
  qrExpiresAt,
  lastError,
}: WhatsappConnectionProps) {
  const router = useRouter();
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState(false);
  const [switchNumberOpen, setSwitchNumberOpen] = useState(false);
  const [switchNumberPending, setSwitchNumberPending] = useState(false);
  const [switchNumberError, setSwitchNumberError] = useState(false);
  const [commandPollingUntil, setCommandPollingUntil] = useState<number | null>(
    null,
  );
  const statusTone = channelStatusLabel(status).tone;
  const statusText =
    status === 'connected'
      ? ptBR.settings.whatsapp.connectedLabel
      : status === 'qr_pending' || status === 'connecting'
        ? ptBR.settings.whatsapp.waitingQrLabel
        : ptBR.settings.whatsapp.disconnectedLabel;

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

  const confirmNumberSwitch = async () => {
    setSwitchNumberPending(true);
    setSwitchNumberError(false);
    try {
      await startPollingAfterSuccess(switchChannelNumberAction, new FormData());
      setSwitchNumberOpen(false);
    } catch {
      setSwitchNumberError(true);
    } finally {
      setSwitchNumberPending(false);
    }
  };

  return (
    <section className="rounded-card border border-fio bg-branco px-5 py-[18px]">
      <div className="flex flex-wrap items-center gap-4">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-fundo text-marinho">
          <Smartphone aria-hidden="true" size={20} />
        </span>
        <div className="min-w-0 space-y-1">
          <p className="flex items-center gap-2 text-[15px] font-semibold text-marinho">
            <span
              aria-hidden="true"
              className={`size-2 rounded-full ${toneDotClasses[statusTone]}`}
            />
            {statusText}
          </p>
          <p className="text-meta">
            {channelLabel} · {phone ? formatPhoneBR(phone) : '—'} · WhatsApp
          </p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {status === 'connected' ? (
            <>
              <Button
                onClick={() => {
                  setSwitchNumberError(false);
                  setSwitchNumberOpen(true);
                }}
                type="button"
                variant="secondary"
              >
                {ptBR.settings.whatsapp.changeNumber}
              </Button>
              <form
                action={(formData) =>
                  startPollingAfterSuccess(logoutChannelAction, formData)
                }
                onSubmit={(event) => {
                  if (
                    !window.confirm(ptBR.settings.whatsapp.logoutConfirmation)
                  ) {
                    event.preventDefault();
                  }
                }}
              >
                <Button type="submit" variant="secondary">
                  {ptBR.settings.whatsapp.disconnect}
                </Button>
              </form>
            </>
          ) : status === 'disconnected' || status === 'logged_out' ? (
            <form
              action={(formData) =>
                startPollingAfterSuccess(connectChannelAction, formData)
              }
            >
              <Button type="submit">{ptBR.settings.whatsapp.connect}</Button>
            </form>
          ) : null}
        </div>
      </div>

      {lastError ? (
        <p className="mt-4 rounded-control bg-alerta/8 p-3 text-[13px] text-alerta">
          <span className="font-medium">
            {ptBR.settings.whatsapp.lastError}:{' '}
          </span>
          {lastError}
        </p>
      ) : null}

      {status === 'qr_pending' && qrCode && qrIsCurrent ? (
        <div className="mt-4 space-y-2 border-t border-fio pt-4">
          {qrDataUrl ? (
            <Image
              alt="QR code para conectar o WhatsApp"
              className="h-64 w-64 border border-fio"
              height={256}
              src={qrDataUrl}
              unoptimized
              width={256}
            />
          ) : qrError ? (
            <p className="text-[13px] text-alerta">
              {ptBR.settings.whatsapp.loadError}
            </p>
          ) : null}
          <p className="text-meta">{ptBR.settings.whatsapp.qrExpires}</p>
        </div>
      ) : null}
      <Modal
        confirmDisabled={switchNumberPending}
        confirmLabel={ptBR.settings.whatsapp.changeNumber}
        onConfirm={() => void confirmNumberSwitch()}
        onOpenChange={setSwitchNumberOpen}
        open={switchNumberOpen}
        title={ptBR.settings.whatsapp.changeNumber}
      >
        <p className="text-[13px] text-texto2">
          {ptBR.settings.whatsapp.switchNumberConfirmation}
        </p>
        {switchNumberError ? (
          <p className="text-[13px] text-alerta" role="alert">
            {ptBR.settings.whatsapp.commandError}
          </p>
        ) : null}
      </Modal>
    </section>
  );
}
