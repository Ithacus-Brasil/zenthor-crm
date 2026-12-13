'use client';

import { useEffect, useState, type FormEvent } from 'react';
import {
  searchTaskContactsAction,
  saveTaskAction,
} from '@/app/(app)/tarefas/actions';
import { ContactSearchCombobox } from '@/components/contacts/contact-search-combobox';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { unknownQuickReplyVariables } from '@/lib/conversations/quick-replies';
import type { TaskPageTask } from '@/lib/tasks/page-data';
import { nextTaskDueAt, taskLocalDateTime } from '@/lib/tasks/tasks';
import type { VisitContactOption } from '@/lib/visits/types';

const taskTypes = [
  { value: 'call', label: 'Ligação' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'visit', label: 'Visita' },
  { value: 'other', label: 'Outro' },
] as const;

const timeOptions = Array.from({ length: 48 }, (_, index) => {
  const minutes = index * 30;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
});

type TaskDialogProps = {
  canReassign: boolean;
  contact?: VisitContactOption;
  currentUserId: string;
  onOpenChange: (open: boolean) => void;
  onSuccess: (taskId: string) => void;
  open: boolean;
  profiles: { id: string; fullName: string }[];
  task?: TaskPageTask | null;
};

function taskContact(task: TaskPageTask | null | undefined) {
  if (!task?.contact_id) return null;
  if (!task.contact) {
    return {
      id: task.contact_id,
      name: 'Contato restrito',
      phone: null,
      modelInterestId: null,
      assigneeUserId: null,
      assigneeName: null,
    };
  }
  return {
    id: task.contact.id,
    name: task.contact.name,
    phone: task.contact.phone,
    modelInterestId: task.contact.modelId,
    assigneeUserId: task.contact.assigneeId,
    assigneeName: task.contact.assigneeName,
  };
}

export function TaskDialog({
  canReassign,
  contact: fixedContact,
  currentUserId,
  onOpenChange,
  onSuccess,
  open,
  profiles,
  task = null,
}: TaskDialogProps) {
  const [title, setTitle] = useState('');
  const [type, setType] = useState<(typeof taskTypes)[number]['value']>('call');
  const [contact, setContact] = useState<VisitContactOption | null>(null);
  const [assigneeId, setAssigneeId] = useState(currentUserId);
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('');
  const [priority, setPriority] = useState<'low' | 'normal' | 'high'>('normal');
  const [suggestedMessage, setSuggestedMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const generatedTask = Boolean(task && task.origin !== 'manual');
  const restrictedContact = Boolean(
    task?.contact_id &&
      !task.contact &&
      contact?.id === task.contact_id,
  );
  const availableTimeOptions =
    dueTime && !timeOptions.includes(dueTime)
      ? [...timeOptions, dueTime].sort()
      : timeOptions;
  const unknownVariables = unknownQuickReplyVariables(suggestedMessage);

  useEffect(() => {
    if (!open) return;

    const initialContact = fixedContact ?? taskContact(task);
    const due = task?.due_at ?? nextTaskDueAt().toISOString();
    const dueFields = taskLocalDateTime(due);
    const preferredAssignee =
      task?.assignee_id ??
      (canReassign
        ? (initialContact?.assigneeUserId ?? currentUserId)
        : currentUserId);
    setTitle(task?.title ?? '');
    setType(task?.type ?? 'call');
    setContact(initialContact);
    setAssigneeId(
      profiles.some(({ id }) => id === preferredAssignee)
        ? preferredAssignee
        : currentUserId,
    );
    setDueDate(dueFields.date);
    setDueTime(dueFields.time);
    setPriority(task?.priority ?? 'normal');
    setSuggestedMessage(task?.suggested_message ?? '');
    setPending(false);
    setError(null);
  }, [canReassign, currentUserId, fixedContact, open, profiles, task]);

  function handleContactChange(next: VisitContactOption | null) {
    setContact(next);
    if (!canReassign) return;
    const activeOwner = profiles.find(({ id }) => id === next?.assigneeUserId);
    setAssigneeId(activeOwner?.id ?? currentUserId);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const contactId = contact?.id ?? null;
      const contactChanged = !task || contactId !== (task.contact_id ?? null);
      const result = await saveTaskAction(task?.id ?? null, {
        title,
        type,
        ...(contactChanged ? { contactId } : {}),
        assigneeId,
        dueDate,
        dueTime,
        priority,
        suggestedMessage: suggestedMessage.trim() || null,
      });
      if ('error' in result) {
        setError(result.error);
        return;
      }
      onSuccess(result.taskId);
    } catch {
      setError('Não foi possível salvar a tarefa. Tente novamente.');
    } finally {
      setPending(false);
    }
  }

  const canSubmit =
    !pending &&
    title.trim().length > 0 &&
    Boolean(dueDate) &&
    Boolean(dueTime) &&
    Boolean(assigneeId);

  return (
    <Modal
      cancelDisabled={pending}
      confirmDisabled={!canSubmit}
      confirmForm="task-dialog-form"
      confirmLabel={pending ? 'Salvando…' : 'Salvar tarefa'}
      confirmType="submit"
      contentClassName="max-w-[560px]"
      onOpenChange={onOpenChange}
      open={open}
      scrollableBody
      title={task ? 'Editar tarefa' : 'Nova tarefa'}
    >
      <form
        className="space-y-4"
        id="task-dialog-form"
        onSubmit={(event) => void handleSubmit(event)}
      >
        <div className="space-y-2">
          <Label htmlFor="task-title">Título *</Label>
          <Input
            id="task-title"
            maxLength={120}
            onChange={(event) => setTitle(event.target.value)}
            readOnly={generatedTask}
            required
            value={title}
          />
        </div>

        <fieldset className="space-y-2" disabled={generatedTask}>
          <legend className="text-[13px] font-medium text-marinho">
            Tipo *
          </legend>
          <div
            className="flex flex-wrap gap-2"
            role="radiogroup"
            aria-label="Tipo"
          >
            {taskTypes.map((option) => (
              <Chip
                aria-checked={type === option.value}
                key={option.value}
                onSelectedChange={(selected) => {
                  if (selected) setType(option.value);
                }}
                role="radio"
                selected={type === option.value}
              >
                {option.label}
              </Chip>
            ))}
          </div>
        </fieldset>

        <div className="space-y-2">
          <ContactSearchCombobox
            contact={contact}
            contactHref={
              restrictedContact ? `/contatos/${task!.contact_id}` : undefined
            }
            disabled={pending || generatedTask || Boolean(fixedContact)}
            id="task-contact"
            label="Contato"
            locked={
              generatedTask || Boolean(fixedContact) || restrictedContact
            }
            onChange={handleContactChange}
            searchAction={searchTaskContactsAction}
          />
          {restrictedContact && !generatedTask ? (
            <Button
              disabled={pending}
              onClick={() => handleContactChange(null)}
              size="sm"
              type="button"
              variant="ghost"
            >
              Remover contato
            </Button>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="task-assignee">Responsável *</Label>
          <Select
            disabled={!canReassign || pending}
            onValueChange={setAssigneeId}
            value={assigneeId}
          >
            <SelectTrigger aria-label="Responsável" id="task-assignee">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {profiles.map((profile) => (
                <SelectItem key={profile.id} value={profile.id}>
                  {profile.fullName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="task-due-date">Vencimento *</Label>
            <Input
              id="task-due-date"
              onChange={(event) => setDueDate(event.target.value)}
              required
              type="date"
              value={dueDate}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="task-due-time">Horário *</Label>
            <Select onValueChange={setDueTime} value={dueTime}>
              <SelectTrigger aria-label="Horário" id="task-due-time">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {availableTimeOptions.map((time) => (
                  <SelectItem key={time} value={time}>
                    {time}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="task-priority">Prioridade</Label>
          <Select
            onValueChange={(value) =>
              setPriority(value as 'low' | 'normal' | 'high')
            }
            value={priority}
          >
            <SelectTrigger aria-label="Prioridade" id="task-priority">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="low">Baixa</SelectItem>
              <SelectItem value="normal">Normal</SelectItem>
              <SelectItem value="high">Alta</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="task-suggested-message">Mensagem sugerida</Label>
          <Textarea
            id="task-suggested-message"
            onChange={(event) => setSuggestedMessage(event.target.value)}
            placeholder="Escreva uma mensagem para revisar antes de enviar."
            rows={4}
            value={suggestedMessage}
          />
          {unknownVariables.length > 0 ? (
            <p className="text-[12px] text-alerta">
              Variáveis desconhecidas:{' '}
              {unknownVariables.map((variable) => `{${variable}}`).join(', ')}
            </p>
          ) : (
            <p className="text-[12px] text-texto2">
              Use {'{name}'}, {'{model}'}, {'{store_name}'} e {'{time}'}.
              {'{time}'}: horário da próxima visita.
            </p>
          )}
        </div>

        {error ? (
          <p className="text-[13px] text-alerta" role="alert">
            {error}
          </p>
        ) : null}
        <button className="hidden" type="submit" />
      </form>
    </Modal>
  );
}
