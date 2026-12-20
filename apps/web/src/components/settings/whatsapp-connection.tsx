'use client';

import Image from 'next/image';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import { formatPhoneBR } from '@zenthor/core';
import { Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Skeleton } from '@/components/ui/skeleton';
import { whatsappAccountTypeLabel } from '@/components/settings/whatsapp-channel-stats';
import { channelStatusLabel } from '@/lib/i18n/channel-status';
import { ptBR } from '@/lib/i18n/pt-BR';
import { createClient } from '@/lib/supabase/client';
import {
  connectChannelAction,
  logoutChannelAction,
  switchChannelNumberAction,
} from '@/app/(app)/ajustes/whatsapp/actions';

type WhatsappConnectionProps = {
  accountType?: 'business' | 'personal' | null;
  channelId: string;
  channelLabel: string;
  status: string;
  phone: string | null;
  qrCode: string | null;
  qrExpiresAt: string | null;
  lastError: string | null;
  canManage: boolean;
  preview?: boolean;
};

const toneDotClasses = {
  green: 'bg-verde',
  amber: 'bg-atencao',
  red: 'bg-alerta',
};

export function WhatsappConnection({
  accountType = null,
  channelId,
  channelLabel,
  status,
  phone,
  qrCode,
  qrExpiresAt,
  lastError,
  canManage,
  preview = false,
}: WhatsappConnectionProps) {
  const router = useRouter();
  const autoQrRequestAttempted = useRef(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [hasDisplayedCurrentQr, setHasDisplayedCurrentQr] = useState(false);
  const [requestStartedAt, setRequestStartedAt] = useState<number | null>(() =>
    preview && status === 'disconnected' ? Date.now() : null,
  );
  const [noResponse, setNoResponse] = useState(false);
  const [requestError, setRequestError] = useState(false);
  const [switchNumberOpen, setSwitchNumberOpen] = useState(false);
  const [switchNumberPending, setSwitchNumberPending] = useState(false);
  const [switchNumberError, setSwitchNumberError] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [disconnectPending, setDisconnectPending] = useState(false);
  const [disconnectError, setDisconnectError] = useState(false);
  const [commandPollingUntil, setCommandPollingUntil] = useState<number | null>(
    null,
  );
  const qrExpiresAtTimestamp = qrExpiresAt ? Date.parse(qrExpiresAt) : NaN;
  const qrIsCurrent =
    status === 'qr_pending' &&
    Boolean(qrCode) &&
    Number.isFinite(qrExpiresAtTimestamp) &&
    qrExpiresAtTimestamp > now;
  const qrExpiredWhileOpen =
    status === 'qr_pending' &&
    Boolean(qrCode) &&
    hasDisplayedCurrentQr &&
    !qrIsCurrent;
  const requestingReplacementQr =
    qrExpiredWhileOpen &&
    requestStartedAt !== null &&
    requestStartedAt >= qrExpiresAtTimestamp;
  const showQrPanel =
    status === 'disconnected' ||
    status === 'logged_out' ||
    status === 'qr_pending';
  const autoRequestOnMount = useRef(
    status === 'disconnected' ||
      status === 'logged_out' ||
      (status === 'qr_pending' && !qrIsCurrent),
  );
  const statusTone = channelStatusLabel(status).tone;
  const statusText =
    status === 'connected'
      ? ptBR.settings.whatsapp.connectedLabel
      : status === 'qr_pending'
        ? ptBR.settings.whatsapp.waitingQrLabel
        : status === 'connecting'
          ? ptBR.settings.whatsapp.connectingLabel
          : ptBR.settings.whatsapp.disconnectedLabel;

  useEffect(() => {
    if (preview) return;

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
  }, [channelId, preview, router]);

  useEffect(() => {
    if (preview) return;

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
  }, [commandPollingUntil, preview, router, status]);

  useEffect(() => {
    let active = true;
    if (!qrCode || status !== 'qr_pending') {
      setQrDataUrl(null);
      setQrError(false);
      return;
    }

    void QRCode.toDataURL(qrCode, { margin: 1, width: 240 })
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

  useEffect(() => {
    if (preview || !qrIsCurrent) return;

    setHasDisplayedCurrentQr(true);
    setNoResponse(false);
    setRequestError(false);
    const timer = setTimeout(
      () => setNow(Date.now()),
      Math.max(0, qrExpiresAtTimestamp - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [preview, qrExpiresAtTimestamp, qrIsCurrent]);

  const requestQr = useCallback(
    async (requestedAt = Date.now(), bypassGuard = false) => {
      if (!canManage || preview) return;

      const storageKey = `zenthor:wa-qr-request:${channelId}`;
      if (!bypassGuard) {
        try {
          const previousRequestAt = Number(sessionStorage.getItem(storageKey));
          const now = Date.now();
          if (
            Number.isFinite(previousRequestAt) &&
            previousRequestAt > 0 &&
            previousRequestAt <= now &&
            now - previousRequestAt < 60_000
          ) {
            setRequestStartedAt(previousRequestAt);
            setNoResponse(now - previousRequestAt >= 45_000);
            setRequestError(false);
            setCommandPollingUntil(previousRequestAt + 60_000);
            return;
          }
        } catch {
          // The connection request should still work when storage is unavailable.
        }
      }

      try {
        sessionStorage.setItem(storageKey, String(requestedAt));
      } catch {
        // The connection request should still work when storage is unavailable.
      }

      setRequestStartedAt(requestedAt);
      setNoResponse(false);
      setRequestError(false);
      setCommandPollingUntil(requestedAt + 60_000);

      try {
        await connectChannelAction(channelId, new FormData());
      } catch {
        setRequestError(true);
      }
    },
    [canManage, channelId, preview],
  );

  useEffect(() => {
    if (
      preview ||
      !canManage ||
      autoQrRequestAttempted.current ||
      !autoRequestOnMount.current
    ) {
      return;
    }
    autoQrRequestAttempted.current = true;

    const now = Date.now();
    const storageKey = `zenthor:wa-qr-request:${channelId}`;
    let requestedAt = now;
    let shouldRequest = true;
    try {
      const previousRequestAt = Number(sessionStorage.getItem(storageKey));
      if (
        Number.isFinite(previousRequestAt) &&
        previousRequestAt > 0 &&
        previousRequestAt <= now &&
        now - previousRequestAt < 60_000
      ) {
        requestedAt = previousRequestAt;
        shouldRequest = false;
      }
    } catch {
      shouldRequest = true;
    }

    if (shouldRequest) {
      void requestQr(requestedAt);
    } else {
      setRequestStartedAt(requestedAt);
      setNoResponse(now - requestedAt >= 45_000);
      setCommandPollingUntil(requestedAt + 60_000);
    }
  }, [canManage, channelId, preview, requestQr]);

  useEffect(() => {
    if (
      preview ||
      requestStartedAt === null ||
      status === 'connected' ||
      qrIsCurrent ||
      (qrExpiredWhileOpen && !requestingReplacementQr)
    ) {
      return;
    }

    const remaining = requestStartedAt + 45_000 - Date.now();
    if (remaining <= 0) {
      setNoResponse(true);
      return;
    }

    const timer = setTimeout(() => setNoResponse(true), remaining);
    return () => clearTimeout(timer);
  }, [
    preview,
    qrExpiredWhileOpen,
    qrIsCurrent,
    requestingReplacementQr,
    requestStartedAt,
    status,
  ]);

  const startPollingAfterSuccess = async (
    action: typeof connectChannelAction,
    formData: FormData,
  ) => {
    await action(channelId, formData);
    setCommandPollingUntil(Date.now() + 60_000);
  };

  const confirmNumberSwitch = async () => {
    if (!canManage || preview) return;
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

  const confirmDisconnect = async () => {
    if (!canManage || preview) return;
    setDisconnectPending(true);
    setDisconnectError(false);
    try {
      await startPollingAfterSuccess(logoutChannelAction, new FormData());
      setDisconnectOpen(false);
    } catch {
      setDisconnectError(true);
    } finally {
      setDisconnectPending(false);
    }
  };

  const showGenerating =
    requestStartedAt !== null &&
    !qrError &&
    (!qrExpiredWhileOpen || requestingReplacementQr) &&
    !noResponse &&
    (!qrIsCurrent || !qrDataUrl);

  return (
    <section className="rounded-card border border-fio bg-branco px-6 py-5">
      <div className="flex flex-wrap items-center gap-3.5">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-fundo text-marinho">
          <Smartphone aria-hidden="true" size={22} />
        </span>
        <div className="min-w-0 space-y-1">
          <p className="flex items-center gap-2 text-size-emphasis font-semibold text-marinho">
            <span
              aria-hidden="true"
              className={`size-2 shrink-0 rounded-full ${toneDotClasses[statusTone]}`}
            />
            {statusText}
          </p>
          <p className="text-section-subtitle">
            {[
              channelLabel,
              phone ? formatPhoneBR(phone) : null,
              whatsappAccountTypeLabel(accountType),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-3">
          {status === 'connected' && (canManage || preview) ? (
            <>
              <Button
                disabled={preview || !canManage}
                onClick={() => {
                  setSwitchNumberError(false);
                  setSwitchNumberOpen(true);
                }}
                type="button"
                variant="secondary"
              >
                {ptBR.settings.whatsapp.changeNumber}
              </Button>
              <Button
                disabled={preview || !canManage}
                onClick={() => {
                  setDisconnectError(false);
                  setDisconnectOpen(true);
                }}
                type="button"
                variant="secondary"
              >
                {ptBR.settings.whatsapp.disconnect}
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {lastError ? (
        <p className="mt-4 rounded-control border border-alerta-borda bg-alerta-fundo px-3 py-2 text-card-body text-alerta">
          <span className="font-medium">
            {ptBR.settings.whatsapp.lastError}:{' '}
          </span>
          {lastError}
        </p>
      ) : null}

      {showQrPanel ? (
        <div className="mt-5 flex flex-wrap items-start gap-8 border-t border-fio pt-5">
          <div className="flex shrink-0 flex-col items-center gap-2">
            <div className="flex size-60 items-center justify-center overflow-hidden rounded-control border border-fio bg-branco">
              {qrIsCurrent && qrDataUrl ? (
                <Image
                  alt="QR code para conectar o WhatsApp"
                  className="size-60 object-contain"
                  height={240}
                  src={qrDataUrl}
                  unoptimized
                  width={240}
                />
              ) : qrExpiredWhileOpen && !requestingReplacementQr ? (
                <span className="px-3 text-center text-meta">
                  {ptBR.settings.whatsapp.qrExpired}
                </span>
              ) : (
                <Skeleton className="size-56" />
              )}
            </div>
            {showGenerating ? (
              <p className="text-label text-marinho">
                {ptBR.settings.whatsapp.qrGenerating}
              </p>
            ) : null}
          </div>
          <div className="flex min-w-0 flex-1 flex-col items-start pt-1">
            <ol className="list-decimal space-y-2 pl-5 text-card-body text-marinho">
              {ptBR.settings.whatsapp.qrSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <p className="mt-3 text-meta">{ptBR.settings.whatsapp.qrExpires}</p>
            {qrError ? (
              <p className="mt-3 text-label text-alerta" role="alert">
                {ptBR.settings.whatsapp.loadError}
              </p>
            ) : null}
            {requestError ? (
              <p className="mt-3 text-label text-alerta" role="alert">
                {ptBR.settings.whatsapp.commandError}
              </p>
            ) : null}
            {qrExpiredWhileOpen && !requestingReplacementQr ? (
              <div className="mt-4 space-y-2">
                <p className="text-label font-semibold text-marinho">
                  {ptBR.settings.whatsapp.qrExpired}
                </p>
                <Button
                  disabled={!canManage || preview}
                  onClick={() => void requestQr()}
                  type="button"
                  variant="secondary"
                >
                  {ptBR.settings.whatsapp.qrGenerateNew}
                </Button>
              </div>
            ) : noResponse ? (
              <div className="mt-4 space-y-2">
                <p className="text-label text-marinho">
                  {ptBR.settings.whatsapp.qrNoResponse}
                </p>
                <Button
                  disabled={!canManage || preview}
                  onClick={() => void requestQr(Date.now(), true)}
                  type="button"
                  variant="secondary"
                >
                  {ptBR.settings.whatsapp.qrRetry}
                </Button>
              </div>
            ) : !qrIsCurrent && requestStartedAt === null ? (
              <Button
                className="mt-4"
                disabled={!canManage || preview}
                onClick={() => void requestQr()}
                type="button"
                variant="primary"
              >
                {ptBR.settings.whatsapp.qrGenerate}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      <Modal
        confirmDisabled={disconnectPending}
        confirmLabel={ptBR.settings.whatsapp.disconnect}
        confirmVariant="destructive-solid"
        onConfirm={() => void confirmDisconnect()}
        onOpenChange={setDisconnectOpen}
        open={disconnectOpen}
        subtitle={ptBR.settings.whatsapp.logoutConfirmation}
        title={ptBR.settings.whatsapp.disconnectTitle}
      >
        {disconnectError ? (
          <p className="text-label text-alerta" role="alert">
            {ptBR.settings.whatsapp.commandError}
          </p>
        ) : null}
      </Modal>
      <Modal
        confirmDisabled={switchNumberPending}
        confirmLabel={ptBR.settings.whatsapp.changeNumber}
        onConfirm={() => void confirmNumberSwitch()}
        onOpenChange={setSwitchNumberOpen}
        open={switchNumberOpen}
        title={ptBR.settings.whatsapp.changeNumber}
      >
        <p className="text-label text-texto2">
          {ptBR.settings.whatsapp.switchNumberConfirmation}
        </p>
        {switchNumberError ? (
          <p className="text-label text-alerta" role="alert">
            {ptBR.settings.whatsapp.commandError}
          </p>
        ) : null}
      </Modal>
    </section>
  );
}
