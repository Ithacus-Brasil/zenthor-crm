'use client';

import {
  formatPhoneBR,
  openingWindow,
  TIMEZONE,
  zonedLocalDayKey,
  zonedLocalTimeToDate,
} from '@zenthor/core';
import type { OpeningHours } from '@zenthor/core';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  rescheduleVisitAction,
  scheduleVisitAction,
} from '@/app/(app)/agenda/actions';
import { ContactSearchCombobox } from '@/components/contacts/contact-search-combobox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { InfoStrip, Modal } from '@/components/ui/modal';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Toggle } from '@/components/ui/toggle';
import {
  formatAgendaTime,
  generateVisitSlots,
  isValidAgendaDateKey,
} from '@/lib/agenda/calendar';
import type { AgendaHoliday } from '@/lib/agenda/calendar';
import type {
  AgendaProfileOption,
  AgendaProductOption,
  AgendaVisit,
} from '@/lib/agenda/page-data';
import { visitConfirmationPreview } from '@/lib/visits/preview';
import { validateVisitSlot } from '@/lib/visits/validation';
import type { VisitContactOption, VisitDialogMode } from '@/lib/visits/types';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';

const durationOptions = [30, 45, 60, 90, 120] as const;

type VisitDialogProps = {
  canReassign: boolean;
  contact?: VisitContactOption;
  currentUserId: string;
  defaultM6Enabled: boolean;
  holidays: AgendaHoliday[];
  hours: OpeningHours;
  initialDate?: string;
  initialTime?: string;
  m5At: `${number}${number}:${number}${number}`;
  m5Enabled: boolean;
  m6MinutesBefore: number;
  mode: VisitDialogMode;
  onOpenChange: (open: boolean) => void;
  onSuccess: (visitId?: string) => void;
  open: boolean;
  profiles: AgendaProfileOption[];
  products: AgendaProductOption[];
  visit?: AgendaVisit;
};

function contactFromVisit(visit: AgendaVisit): VisitContactOption | undefined {
  if (!visit.contact) return undefined;
  return {
    id: visit.contact.id,
    name: visit.contact.name,
    phone: visit.contact.phone,
    modelInterestId: visit.contact.modelInterestId,
    assigneeUserId: visit.contact.assigneeUserId,
    assigneeName: visit.contact.assigneeName ?? null,
  };
}

function timeValue(value: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: TIMEZONE,
  }).formatToParts(new Date(value));
  return `${parts.find((part) => part.type === 'hour')?.value}:${parts.find((part) => part.type === 'minute')?.value}`;
}

function contactLabel(contact: VisitContactOption) {
  return (
    contact.name || (contact.phone ? formatPhoneBR(contact.phone) : 'Contato')
  );
}

function defaultSellerSelection({
  canReassign,
  contactAssigneeId,
  currentUserId,
  preferredSellerId,
  preferredSellerName,
  profiles,
}: {
  canReassign: boolean;
  contactAssigneeId: string | null;
  currentUserId: string;
  preferredSellerId: string | null;
  preferredSellerName: string | null;
  profiles: AgendaProfileOption[];
}) {
  const preferredSeller = profiles.find(({ id }) => id === preferredSellerId);
  const contactAssignee = profiles.find(({ id }) => id === contactAssigneeId);
  const notice =
    preferredSellerId && !preferredSeller && preferredSellerName
      ? `${preferredSellerName} está inativo; escolha outro vendedor`
      : null;
  if (!canReassign) return { id: currentUserId, notice };

  const seller =
    preferredSeller ??
    contactAssignee ??
    profiles.find(({ id }) => id === currentUserId) ??
    profiles[0];
  return {
    id: seller?.id ?? '',
    notice,
  };
}

export function VisitDialog({
  canReassign,
  contact,
  currentUserId,
  defaultM6Enabled,
  holidays,
  hours,
  initialDate,
  initialTime,
  m5At,
  m5Enabled,
  m6MinutesBefore,
  mode,
  onOpenChange,
  onSuccess,
  open,
  profiles,
  products,
  visit,
}: VisitDialogProps) {
  const visitContact = useMemo(
    () => (visit ? contactFromVisit(visit) : undefined),
    [visit],
  );
  const fixedContact = contact ?? visitContact;
  const preferredSeller = defaultSellerSelection({
    canReassign,
    contactAssigneeId: visit?.contact
      ? visit.contact.assigneeUserId
      : (fixedContact?.assigneeUserId ?? null),
    currentUserId,
    preferredSellerId: visit?.seller_id ?? fixedContact?.assigneeUserId ?? null,
    preferredSellerName: visit
      ? visit.sellerName
      : (fixedContact?.assigneeName ?? null),
    profiles,
  });
  const [selectedContact, setSelectedContact] =
    useState<VisitContactOption | null>(fixedContact ?? null);
  const [date, setDate] = useState(
    initialDate ??
      (visit
        ? zonedLocalDayKey(new Date(visit.starts_at), TIMEZONE)
        : zonedLocalDayKey(new Date(), TIMEZONE)),
  );
  const [durationMin, setDurationMin] = useState(visit?.duration_min ?? 60);
  const [time, setTime] = useState(
    initialTime ?? (visit ? timeValue(visit.starts_at) : ''),
  );
  const initialSlotResolved = useRef(false);
  const userSelectedTime = useRef(Boolean(initialTime || visit));
  const [sellerId, setSellerId] = useState(preferredSeller.id);
  const [inactiveSellerNotice, setInactiveSellerNotice] = useState(
    preferredSeller.notice,
  );
  const [productId, setProductId] = useState(
    visit?.product_id ??
      (products.some(({ id }) => id === fixedContact?.modelInterestId)
        ? fixedContact?.modelInterestId
        : 'none'),
  );
  const [sendM6, setSendM6] = useState(
    visit?.send_reminder_m6 ?? defaultM6Enabled,
  );
  const [notes, setNotes] = useState(visit?.notes ?? '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => new Date());
  const today = zonedLocalDayKey(now, TIMEZONE);
  const validDate = isValidAgendaDateKey(date);
  const availableProfiles = canReassign
    ? profiles
    : profiles.filter(({ id }) => id === currentUserId);
  const fixedContactName = selectedContact ? contactLabel(selectedContact) : '';
  const slots = useMemo(() => {
    if (!validDate) return [];
    return generateVisitSlots({
      day: date,
      durationMin,
      hours,
      holidays,
      now,
    });
  }, [date, durationMin, holidays, hours, now, validDate]);
  const closedDay =
    validDate && !openingWindow(date, hours, holidays, TIMEZONE);
  const slotError =
    validDate && time.length > 0
      ? validateVisitSlot({
          date,
          time,
          durationMin,
          holidays,
          hours,
          now,
        })
      : null;
  const preview = useMemo(() => {
    if (!validDate || !time) return null;
    try {
      return visitConfirmationPreview({
        m5At,
        m5Enabled,
        m6MinutesBefore,
        plannedAt: now,
        sendM6,
        startsAt: zonedLocalTimeToDate(date, time, TIMEZONE),
      });
    } catch {
      return null;
    }
  }, [date, m5At, m5Enabled, m6MinutesBefore, now, sendM6, time, validDate]);
  const canSubmit =
    !pending &&
    validDate &&
    !slotError &&
    time.length > 0 &&
    sellerId.length > 0 &&
    (mode === 'reschedule' || Boolean(selectedContact));

  useEffect(() => {
    setTime((current) => {
      if (slots.some((slot) => slot.time === current)) {
        initialSlotResolved.current = true;
        return current;
      }
      if (slots.length === 0) return '';
      if (!initialSlotResolved.current) {
        initialSlotResolved.current = true;
        return slots[0]!.time;
      }
      return '';
    });
  }, [slots]);

  function selectContact(next: VisitContactOption) {
    setSelectedContact(next);
    const sellerSelection = defaultSellerSelection({
      canReassign,
      contactAssigneeId: next.assigneeUserId,
      currentUserId,
      preferredSellerId: next.assigneeUserId,
      preferredSellerName: next.assigneeName ?? null,
      profiles,
    });
    setSellerId(sellerSelection.id);
    setInactiveSellerNotice(sellerSelection.notice);
    setProductId(
      products.some(({ id }) => id === next.modelInterestId)
        ? (next.modelInterestId ?? 'none')
        : 'none',
    );
    setError(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!validDate) return;

    if (mode === 'create' && !selectedContact) {
      setError('Selecione um contato.');
      return;
    }
    if (!time || slotError) {
      setError(slotError ?? 'Selecione um horário disponível.');
      return;
    }
    setError(null);
    setPending(true);
    const submit =
      mode === 'create'
        ? scheduleVisitAction({
            contactId: selectedContact!.id,
            date,
            time,
            durationMin,
            sellerId,
            productId: productId === 'none' ? null : productId,
            sendReminderM6: sendM6,
            notes,
          })
        : rescheduleVisitAction({
            visitId: visit!.id,
            date,
            time,
            sellerId,
            sendReminderM6: sendM6,
          });

    void submit
      .then((result) => {
        if ('error' in result) {
          notify.error(result.error);
          return;
        }
        notify.success(
          mode === 'create'
            ? ptBR.contacts.activity.visitScheduled
            : ptBR.contacts.activity.visitRescheduled,
        );
        onSuccess(result.visitId);
      })
      .catch(() => {
        notify.error(ptBR.contacts.errors.visitSave);
      })
      .finally(() => setPending(false));
  }

  return (
    <Modal
      cancelDisabled={pending}
      confirmDisabled={!canSubmit}
      confirmForm="visit-dialog-form"
      confirmLabel={
        pending
          ? 'Salvando…'
          : mode === 'create'
            ? 'Agendar visita'
            : 'Remarcar visita'
      }
      confirmType="submit"
      contentClassName="max-w-dialog-compact"
      onOpenChange={onOpenChange}
      open={open}
      scrollableBody
      subtitle={
        selectedContact
          ? `${fixedContactName}${selectedContact.phone ? ` · ${formatPhoneBR(selectedContact.phone)}` : ''}`
          : undefined
      }
      title={mode === 'create' ? 'Agendar visita' : 'Remarcar visita'}
    >
      <form
        className="space-y-4"
        id="visit-dialog-form"
        onSubmit={handleSubmit}
      >
        {fixedContact && selectedContact ? null : (
          <ContactSearchCombobox
            contact={selectedContact}
            id="visit-contact"
            label="Contato *"
            onChange={(next) => {
              if (next) {
                selectContact(next);
              } else {
                setSelectedContact(null);
                setError(null);
              }
            }}
          />
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="visit-date">Data *</Label>
            <Input
              id="visit-date"
              min={today}
              onChange={(event) => {
                if (!userSelectedTime.current) {
                  initialSlotResolved.current = false;
                }
                setDate(event.target.value);
                setTime('');
                setError(null);
              }}
              required
              type="date"
              value={date}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="visit-time">Horário *</Label>
            <Select
              disabled={closedDay || slots.length === 0 || pending}
              onValueChange={(value) => {
                userSelectedTime.current = true;
                setTime(value);
              }}
              value={time}
            >
              <SelectTrigger aria-label="Horário" id="visit-time">
                <SelectValue
                  placeholder={
                    closedDay
                      ? 'Loja fechada neste dia'
                      : slots.length > 0 && !time
                        ? 'Escolha um horário'
                        : 'Selecione'
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {slots.map((slot) => (
                  <SelectItem key={slot.time} value={slot.time}>
                    {formatAgendaTime(slot.startsAt)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        {closedDay ? (
          <InfoStrip>Loja fechada neste dia.</InfoStrip>
        ) : slots.length === 0 ? (
          <InfoStrip>
            Não há horários futuros que caibam na duração escolhida.
          </InfoStrip>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="visit-duration">Duração</Label>
            {mode === 'reschedule' ? (
              <div className="flex h-10 items-center rounded-control border border-fio bg-fundo px-3 text-size-label text-texto2">
                {durationMin} min
              </div>
            ) : (
              <Select
                onValueChange={(value) => {
                  setDurationMin(Number(value));
                }}
                value={String(durationMin)}
              >
                <SelectTrigger aria-label="Duração" id="visit-duration">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {durationOptions.map((duration) => (
                    <SelectItem key={duration} value={String(duration)}>
                      {duration} min
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="visit-seller">Vendedor</Label>
            <Select
              disabled={!canReassign || pending}
              onValueChange={(value) => {
                setSellerId(value);
                setInactiveSellerNotice(null);
              }}
              value={sellerId}
            >
              <SelectTrigger aria-label="Vendedor" id="visit-seller">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {availableProfiles.map((profile) => (
                  <SelectItem key={profile.id} value={profile.id}>
                    {profile.fullName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {inactiveSellerNotice ? (
              <p className="text-size-caption text-alerta" role="status">
                {inactiveSellerNotice}
              </p>
            ) : null}
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="visit-product">Modelo</Label>
          {mode === 'reschedule' ? (
            <div className="flex h-10 items-center rounded-control border border-fio bg-fundo px-3 text-size-label text-texto2">
              {visit?.productModel ?? 'Sem modelo'}
            </div>
          ) : (
            <Select onValueChange={setProductId} value={productId ?? 'none'}>
              <SelectTrigger aria-label="Modelo" id="visit-product">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Sem modelo</SelectItem>
                {products.map((product) => (
                  <SelectItem key={product.id} value={product.id}>
                    {[product.brand, product.model, product.version]
                      .filter(Boolean)
                      .join(' ')}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 rounded-control border border-fio px-3 py-3">
          <div>
            <p className="text-size-label font-medium text-marinho">
              Lembrete 30 min antes
            </p>
            <p className="text-size-caption text-texto2">Opcional</p>
          </div>
          <Toggle
            aria-label="Lembrete 30 min antes"
            checked={sendM6}
            disabled={pending}
            onCheckedChange={setSendM6}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="visit-notes">Observações</Label>
          <Textarea
            disabled={mode === 'reschedule' || pending}
            id="visit-notes"
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Adicione detalhes para a visita"
            rows={3}
            value={notes}
          />
        </div>

        {preview ? (
          <InfoStrip>
            <div className="space-y-1">
              <p>{preview.confirmation}</p>
              <p>{preview.reminder}</p>
              {mode === 'create' ? (
                <p>O lead vai para Visita agendada.</p>
              ) : null}
            </div>
          </InfoStrip>
        ) : null}
        {error ? (
          <p className="text-size-label text-alerta" role="alert">
            {error}
          </p>
        ) : null}
        {slotError ? (
          <p className="text-size-caption text-alerta" role="status">
            {slotError}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
