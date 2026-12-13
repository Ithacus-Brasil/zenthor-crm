'use client';

import { AlertTriangle, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { updateTaskStatusAction } from '@/app/(app)/tarefas/actions';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Tag } from '@/components/ui/tag';
import type { ContactTaskSummary } from '@/lib/tasks/page-data';
import { taskSection } from '@/lib/tasks/tasks';
import type { VisitContactOption } from '@/lib/visits/types';
import type { VisitDialogData } from '@/lib/agenda/page-data';
import { TaskDialog } from './task-dialog';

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
  const [error, setError] = useState<string | null>(null);
  const now = new Date();

  async function completeTask(taskId: string) {
    setPendingTaskId(taskId);
    setError(null);
    try {
      const result = await updateTaskStatusAction(taskId, 'done');
      if ('error' in result) {
        setError(result.error);
        return;
      }
      router.refresh();
    } catch {
      setError('Não foi possível concluir a tarefa.');
    } finally {
      setPendingTaskId(null);
    }
  }

  return (
    <>
      <Card className="space-y-3 p-4" data-slot="contact-tasks-card">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-semibold text-marinho">Tarefas</h2>
          <Button
            onClick={() => setDialogOpen(true)}
            size="sm"
            type="button"
            variant="secondary"
          >
            <Plus aria-hidden="true" size={14} />
            Nova
          </Button>
        </div>

        {tasks.open.length > 0 ? (
          <div className="space-y-1">
            {tasks.open.map((task) => {
              const overdue = taskSection(task.due_at, now) === 'overdue';
              return (
                <div
                  className="flex items-start gap-2 rounded-control px-1 py-2"
                  key={task.id}
                >
                  <Checkbox
                    aria-label={`Concluir tarefa: ${task.title}`}
                    checked={false}
                    disabled={pendingTaskId === task.id}
                    onCheckedChange={() => void completeTask(task.id)}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-2">
                      {overdue ? (
                        <AlertTriangle
                          aria-label="Tarefa atrasada"
                          className="shrink-0 text-alerta"
                          size={14}
                        />
                      ) : null}
                      <p className="min-w-0 flex-1 break-words text-[13px] font-medium text-marinho">
                        {task.title}
                      </p>
                      <span
                        className={`shrink-0 text-[11px] ${
                          overdue ? 'font-medium text-alerta' : 'text-texto2'
                        }`}
                      >
                        {dueLabel(task.due_at)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-[13px] text-texto2">Nenhuma tarefa aberta.</p>
        )}

        {tasks.done.length > 0 ? (
          <div className="space-y-1 border-t border-fio pt-3">
            {tasks.done.map((task) => (
              <div
                className="flex items-start justify-between gap-2 py-1"
                key={task.id}
              >
                <p className="break-words text-[12px] text-texto2 line-through">
                  {task.title}
                </p>
                <Tag className="shrink-0">Feita</Tag>
              </div>
            ))}
          </div>
        ) : null}
        {error ? (
          <p className="text-[12px] text-alerta" role="alert">
            {error}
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
