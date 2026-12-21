'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type { Announcements, DragEndEvent } from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { MoreHorizontal, GripVertical } from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { DropdownMenu, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { InlineAddRow } from '@/components/settings/inline-add-row';
import { InlineEditInput } from '@/components/settings/inline-edit-input';
import { Modal } from '@/components/ui/modal';
import { Tag } from '@/components/ui/tag';
import {
  addPipelineStageAction,
  deletePipelineStageAction,
  reorderPipelineStagesAction,
  saveAutoLostDaysAction,
  savePipelineAlertMinutesAction,
  setPipelineStageActiveAction,
  updatePipelineStageAction,
} from '@/app/(app)/ajustes/pipeline-actions';
import type { PipelinePhase } from '@/lib/settings/schemas';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';

type PipelineStage = {
  id: string;
  name: string;
  phase: PipelinePhase;
  position: number;
  system_kind: string | null;
  active: boolean;
};

const screenReaderInstructions = {
  draggable: ptBR.settings.pipeline.dragInstructions,
};

function StageRow({
  busy,
  editable,
  stage,
}: {
  busy: boolean;
  editable: boolean;
  stage: PipelineStage;
}) {
  const router = useRouter();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const {
    attributes,
    isDragging,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
  } = useSortable({
    disabled: !editable || busy,
    id: stage.id,
  });

  const canToggleActive = !stage.system_kind || !stage.active;
  const canDelete = !stage.system_kind;
  const hasActions = canToggleActive || canDelete;

  function saveName(value: string) {
    const formData = new FormData();
    formData.set('name', value);
    return updatePipelineStageAction(stage.id, null, formData);
  }

  function updateActive() {
    const formData = new FormData();
    formData.set('active', String(!stage.active));
    startTransition(async () => {
      const result = await setPipelineStageActiveAction(
        stage.id,
        null,
        formData,
      );
      if (result?.error) {
        notify.error(result.error);
        return;
      }

      notify.success(ptBR.settings.inlineEdit.saved);
      router.refresh();
    });
  }

  function deleteStage() {
    startTransition(async () => {
      const result = await deletePipelineStageAction(
        stage.id,
        null,
        new FormData(),
      );
      if (result?.error) {
        notify.error(result.error);
        return;
      }

      setDeleteOpen(false);
      notify.success(ptBR.settings.pipeline.stageDeleted);
      router.refresh();
    });
  }

  return (
    <>
      <li
        className={`flex min-h-13 items-center gap-3 px-6 py-1 ${
          stage.active ? '' : 'opacity-60'
        } ${isDragging ? 'z-10' : ''}`}
        data-sortable-id={stage.id}
        ref={setNodeRef}
        style={{
          transform: CSS.Transform.toString(transform),
          transition,
        }}
      >
        {editable ? (
          <button
            {...attributes}
            {...listeners}
            aria-label={ptBR.settings.pipeline.reorderLabel(stage.name)}
            className="shrink-0 cursor-grab touch-none text-texto2 focus-visible:outline-none focus-visible:shadow-focus active:cursor-grabbing"
            disabled={busy}
            ref={setActivatorNodeRef}
            type="button"
          >
            <GripVertical aria-hidden="true" size={16} />
          </button>
        ) : (
          <GripVertical
            aria-hidden="true"
            className="shrink-0 text-texto2"
            size={16}
          />
        )}
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <InlineEditInput
            className="min-w-0 flex-1"
            disabled={!editable || busy || pending}
            invalidMessage={ptBR.settings.validation.stageNameRequired}
            label={ptBR.settings.pipeline.stageName}
            name="name"
            onSave={saveName}
            value={stage.name}
          />
          {stage.system_kind ? (
            <Tag className="shrink-0">{ptBR.settings.pipeline.system}</Tag>
          ) : null}
          {!stage.active ? (
            <Tag className="shrink-0">{ptBR.settings.pipeline.inactive}</Tag>
          ) : null}
        </div>
        {editable ? (
          <div className="flex w-8 shrink-0 justify-end">
            {/* Active system stages have no available action, so they get
                no menu instead of an empty one. */}
            {hasActions ? (
              <DropdownMenu
                label={ptBR.settings.listActions.actionsFor(stage.name)}
                trigger={<MoreHorizontal aria-hidden="true" size={16} />}
                triggerRef={triggerRef}
              >
                {canToggleActive ? (
                  <DropdownMenuItem onClick={updateActive}>
                    {stage.active
                      ? ptBR.settings.listActions.deactivate
                      : ptBR.settings.listActions.activate}
                  </DropdownMenuItem>
                ) : null}
                {canDelete ? (
                  <DropdownMenuItem
                    destructive
                    onClick={() => setDeleteOpen(true)}
                  >
                    {ptBR.settings.listActions.delete}
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenu>
            ) : null}
          </div>
        ) : null}
      </li>
      {editable && !stage.system_kind ? (
        <Modal
          confirmDisabled={pending}
          confirmLabel={ptBR.settings.listActions.delete}
          confirmVariant="destructive-solid"
          onConfirm={deleteStage}
          onOpenChange={setDeleteOpen}
          open={deleteOpen}
          returnFocusRef={triggerRef}
          subtitle={`${stage.name} será excluída.`}
          title={ptBR.settings.pipeline.deleteTitle}
        >
          <p className="text-body text-marinho">
            {ptBR.settings.pipeline.deleteConfirm}
          </p>
        </Modal>
      ) : null}
    </>
  );
}

function PipelineStageSection({
  editable,
  phase,
  stages,
}: {
  editable: boolean;
  phase: PipelinePhase;
  stages: PipelineStage[];
}) {
  const router = useRouter();
  const [items, setItems] = useState(stages);
  const [pending, startTransition] = useTransition();
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  useEffect(() => {
    setItems(stages);
  }, [stages]);

  const announcements: Announcements = {
    onDragStart({ active }) {
      const stage = items.find((item) => item.id === active.id);
      return stage ? ptBR.settings.pipeline.dragLifted(stage.name) : undefined;
    },
    onDragOver({ active, over }) {
      if (!over) return undefined;
      const stage = items.find((item) => item.id === active.id);
      const position = items.findIndex((item) => item.id === over.id) + 1;
      return stage
        ? ptBR.settings.pipeline.dragMoved(stage.name, position, items.length)
        : undefined;
    },
    onDragEnd({ active, over }) {
      const stage = items.find((item) => item.id === active.id);
      const position = over
        ? items.findIndex((item) => item.id === over.id) + 1
        : items.findIndex((item) => item.id === active.id) + 1;
      return stage
        ? ptBR.settings.pipeline.dragDropped(stage.name, position)
        : undefined;
    },
    onDragCancel({ active }) {
      const stage = items.find((item) => item.id === active.id);
      return stage
        ? ptBR.settings.pipeline.dragCancelled(stage.name)
        : undefined;
    },
  };

  function reorder(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id || pending) return;

    const oldIndex = items.findIndex((item) => item.id === active.id);
    const newIndex = items.findIndex((item) => item.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;

    const previousItems = items;
    const nextItems = arrayMove(items, oldIndex, newIndex);
    setItems(nextItems);
    startTransition(async () => {
      try {
        const result = await reorderPipelineStagesAction(
          phase,
          nextItems.map(({ id }) => id),
        );
        if (result?.error) {
          setItems(previousItems);
          notify.error(result.error);
          return;
        }

        notify.success(ptBR.settings.pipeline.stageReordered);
        router.refresh();
      } catch {
        setItems(previousItems);
        notify.error(ptBR.settings.pipeline.stageOrderError);
      }
    });
  }

  const title =
    phase === 'presales'
      ? ptBR.settings.pipeline.presales
      : ptBR.settings.pipeline.sales;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <DndContext
          accessibility={{ announcements, screenReaderInstructions }}
          collisionDetection={closestCenter}
          onDragEnd={reorder}
          sensors={sensors}
        >
          <SortableContext
            disabled={!editable || pending}
            items={items.map(({ id }) => id)}
            strategy={verticalListSortingStrategy}
          >
            <ol className="divide-y divide-fio border-y border-fio">
              {items.map((stage) => (
                <StageRow
                  busy={pending}
                  editable={editable}
                  key={stage.id}
                  stage={stage}
                />
              ))}
              {items.length === 0 ? (
                <li className="px-6 py-4 text-body text-texto2">
                  {ptBR.settings.pipeline.noStages}
                </li>
              ) : null}
            </ol>
          </SortableContext>
        </DndContext>
        {editable ? (
          <div className="px-6 py-2">
            <InlineAddRow
              addLabel={ptBR.settings.pipeline.addStage}
              errorMessage={ptBR.settings.pipeline.stageError}
              label={ptBR.settings.pipeline.stageName}
              onAdd={(value) => {
                const formData = new FormData();
                formData.set('name', value);
                return addPipelineStageAction(phase, null, formData);
              }}
              successMessage={ptBR.settings.pipeline.stageAdded}
            />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function AutoLostDaysCard({
  autoLostDays,
  editable,
}: {
  autoLostDays: number;
  editable: boolean;
}) {
  function saveDays(value: string) {
    const formData = new FormData();
    formData.set('auto_lost_days', value);
    return saveAutoLostDaysAction(null, formData);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{ptBR.settings.pipeline.autoLost}</CardTitle>
        <CardDescription>
          {ptBR.settings.pipeline.autoLostDescription.replace(
            '{days}',
            String(autoLostDays),
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="max-w-xs">
          <InlineEditInput
            disabled={!editable}
            invalidMessage={ptBR.settings.validation.autoLostDaysInvalid}
            label={ptBR.settings.pipeline.autoLostDays}
            max={90}
            min={1}
            name="auto_lost_days"
            onSave={saveDays}
            suffix="dias"
            type="number"
            value={autoLostDays}
          />
        </div>
      </CardContent>
    </Card>
  );
}

function PipelineTimeAlertsCard({
  qualifiedAlertMinutes,
  unansweredAlertMinutes,
  editable,
}: {
  qualifiedAlertMinutes: number;
  unansweredAlertMinutes: number;
  editable: boolean;
}) {
  function saveMinutes(
    field: 'qualified_alert_minutes' | 'unanswered_alert_minutes',
    value: string,
  ) {
    const formData = new FormData();
    formData.set('minutes', value);
    return savePipelineAlertMinutesAction(field, null, formData);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{ptBR.settings.pipeline.timeAlertsTitle}</CardTitle>
        <CardDescription>
          {ptBR.settings.pipeline.timeAlertsDescription}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="max-w-xs">
          <p className="mb-2 text-size-body font-medium text-texto">
            {ptBR.settings.pipeline.qualifiedAlertMinutes}
          </p>
          <InlineEditInput
            disabled={!editable}
            invalidMessage={
              ptBR.settings.validation.pipelineAlertMinutesInvalid
            }
            key={qualifiedAlertMinutes}
            label={ptBR.settings.pipeline.qualifiedAlertMinutes}
            max={10080}
            min={1}
            name="qualified_alert_minutes"
            onSave={(value) => saveMinutes('qualified_alert_minutes', value)}
            suffix="min"
            type="number"
            value={qualifiedAlertMinutes}
          />
          <p className="mt-1 text-size-caption text-texto2">
            {ptBR.settings.pipeline.qualifiedAlertDescription}
          </p>
        </div>
        <div className="max-w-xs">
          <p className="mb-2 text-size-body font-medium text-texto">
            {ptBR.settings.pipeline.unansweredAlertMinutes}
          </p>
          <InlineEditInput
            disabled={!editable}
            invalidMessage={
              ptBR.settings.validation.pipelineAlertMinutesInvalid
            }
            key={unansweredAlertMinutes}
            label={ptBR.settings.pipeline.unansweredAlertMinutes}
            max={10080}
            min={1}
            name="unanswered_alert_minutes"
            onSave={(value) => saveMinutes('unanswered_alert_minutes', value)}
            suffix="min"
            type="number"
            value={unansweredAlertMinutes}
          />
          <p className="mt-1 text-size-caption text-texto2">
            {ptBR.settings.pipeline.unansweredAlertDescription}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

export function PipelineSettings({
  stages,
  autoLostDays,
  qualifiedAlertMinutes,
  unansweredAlertMinutes,
  canEditStages,
  canEditSettings,
}: {
  stages: PipelineStage[];
  autoLostDays: number;
  qualifiedAlertMinutes: number;
  unansweredAlertMinutes: number;
  canEditStages: boolean;
  canEditSettings: boolean;
}) {
  const presalesStages = stages.filter((stage) => stage.phase === 'presales');
  const salesStages = stages.filter((stage) => stage.phase === 'sales');

  return (
    <div className="space-y-4">
      <AutoLostDaysCard
        autoLostDays={autoLostDays}
        editable={canEditSettings}
        key={autoLostDays}
      />
      <PipelineTimeAlertsCard
        editable={canEditSettings}
        qualifiedAlertMinutes={qualifiedAlertMinutes}
        unansweredAlertMinutes={unansweredAlertMinutes}
      />
      <PipelineStageSection
        editable={canEditStages}
        key="presales"
        phase="presales"
        stages={presalesStages}
      />
      <PipelineStageSection
        editable={canEditStages}
        key="sales"
        phase="sales"
        stages={salesStages}
      />
    </div>
  );
}
