'use client';

import { AlertTriangle, Check, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { updateTaskStatusAction } from '@/app/(app)/tarefas/actions';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import type { ContactTaskSummary } from '@/lib/tasks/page-data';
import { taskSection } from '@/lib/tasks/tasks';
import type { VisitContactOption } from '@/lib/visits/types';
import type { VisitDialogData } from '@/lib/agenda/page-data';
import { TaskDialog } from './task-dialog';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';

type ContactTasksCardProps = {
  contact: VisitContactOption;
  data: VisitDialogData;
  tasks: ContactTaskSummary;
};

function dueLabel(value: string) {
  const date = new Date(value);
  const day = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'America/Sao_Paulo',
  }).format(date);
  return day;
}

export function ContactTasksCard({
  contact,
  data,
  tasks,
}: ContactTasksCardProps) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [pendingTaskId, setPendingTaskId] = useState<string | null>(null);
  const now = new Date();

  async function completeTask(taskId: string) {
    setPendingTaskId(taskId);
    try {
      const result = await updateTaskStatusAction(taskId, 'done');
      if ('error' in result) {
        notify.error(result.error);
        return;
      }
      notify.success(ptBR.tasks.completed);
      router.refresh();
    } catch {
      notify.error(ptBR.tasks.statusUpdateError);
    } finally {
      setPendingTaskId(null);
    }
  }

  return (
    <>
      <Card className="px-5 py-4.5" data-slot="contact-tasks-card">
        <div className="flex h-5 items-center justify-between gap-3">
          <h2 className="text-size-body font-semibold text-marinho">Tarefas</h2>
          <Button
            className="-mr-3"
            iconLeft={Plus}
            onClick={() => setDialogOpen(true)}
            size="sm"
            type="button"
            variant="ghost"
          >
            Nova
          </Button>
        </div>

        {tasks.open.length > 0 || tasks.done.length > 0 ? (
          <ul className="mt-2.5 space-y-0.5">
            {tasks.open.map((task) => {
              const overdue = taskSection(task.due_at, now) === 'overdue';
              return (
                <li className="flex items-center gap-1" key={task.id}>
                  <Checkbox
                    aria-label={`Concluir tarefa: ${task.title}`}
                    checked={false}
                    className="-ml-2 shrink-0"
                    disabled={pendingTaskId === task.id}
                    onCheckedChange={() => void completeTask(task.id)}
                  />
                  {overdue ? (
                    <AlertTriangle
                      aria-label="Tarefa atrasada"
                      className="shrink-0 text-alerta"
                      size={14}
                    />
                  ) : null}
                  <p className="min-w-0 flex-1 break-words text-size-label text-marinho">
                    {task.title}
                  </p>
                  <span
                    className={`shrink-0 text-size-caption ${
                      overdue ? 'font-medium text-alerta' : 'text-texto2'
                    }`}
                  >
                    {dueLabel(task.due_at)}
                  </span>
                </li>
              );
            })}
            {tasks.done.map((task) => (
              <li className="flex items-center gap-1" key={task.id}>
                <span
                  aria-hidden="true"
                  className="-ml-2 flex size-8 shrink-0 items-center justify-center"
                >
                  <span className="flex size-4 items-center justify-center rounded-sm bg-marinho text-branco">
                    <Check size={12} strokeWidth={3} />
                  </span>
                </span>
                <p className="min-w-0 flex-1 break-words text-size-label text-texto2 line-through">
                  {task.title}
                </p>
                <span className="shrink-0 text-size-caption text-texto2">
                  Feita
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        {tasks.open.length === 0 ? (
          <p className="mt-3 text-size-label text-texto2">
            Nenhuma tarefa aberta.
          </p>
        ) : null}
      </Card>

      <TaskDialog
        canReassign={data.canReassign}
        contact={contact}
        currentUserId={data.currentUserId}
        onOpenChange={setDialogOpen}
        onSuccess={() => {
          setDialogOpen(false);
          router.refresh();
        }}
        open={dialogOpen}
        profiles={data.profiles}
      />
    </>
  );
}
