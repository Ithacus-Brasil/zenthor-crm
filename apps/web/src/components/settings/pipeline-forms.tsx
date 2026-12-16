'use client';

import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { SettingsLabel as Label } from '@/components/settings/settings-label';
import { Tag } from '@/components/ui/tag';
import {
  addPipelineStageAction,
  deletePipelineStageAction,
  movePipelineStageAction,
  saveAutoLostDaysAction,
  setPipelineStageActiveAction,
  updatePipelineStageAction,
} from '@/app/(app)/ajustes/pipeline-actions';
import { SettingsActionMessage } from '@/components/settings/settings-action-message';
import { useFormAction } from '@/components/forms/use-form-action';
import type { PipelinePhase } from '@/lib/settings/schemas';
import { ptBR } from '@/lib/i18n/pt-BR';

type PipelineStage = {
  id: string;
  name: string;
  phase: PipelinePhase;
  position: number;
  system_kind: string | null;
  active: boolean;
};

function PipelineStageRow({
  stage,
  phase,
  index,
  stageCount,
  editable,
}: {
  stage: PipelineStage;
  phase: PipelinePhase;
  index: number;
  stageCount: number;
  editable: boolean;
}) {
  const [renameState, renameOnSubmit, renamePending] = useFormAction(
    updatePipelineStageAction.bind(null, stage.id),
  );
  const [activeState, activeOnSubmit, activePending] = useFormAction(
    setPipelineStageActiveAction.bind(null, stage.id),
  );
  const [deleteState, deleteOnSubmit, deletePending] = useFormAction(
    deletePipelineStageAction.bind(null, stage.id),
  );
  const [moveState, moveOnSubmit, movePending] = useFormAction(
    movePipelineStageAction.bind(null, phase, stage.id),
  );

  return (
    <li className="rounded-card border border-fio bg-branco p-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <form
          className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-end"
          method="post"
          onSubmit={renameOnSubmit}
        >
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Label htmlFor={`stage-name-${stage.id}`}>
              {ptBR.settings.pipeline.stageName}
            </Label>
            <Input
              defaultValue={stage.name}
              disabled={!editable}
              id={`stage-name-${stage.id}`}
              name="name"
              required
              type="text"
            />
          </div>
          {editable ? (
            <Button disabled={renamePending} type="submit" variant="secondary">
              {ptBR.settings.pipeline.saveStage}
            </Button>
          ) : null}
          {stage.system_kind ? (
            <Tag className="bg-faixa text-marinho">
              {ptBR.settings.pipeline.system}
            </Tag>
          ) : null}
        </form>
        <div className="flex flex-wrap items-center gap-3">
          <Tag
            className={
              stage.active ? 'bg-verde/8 text-verde' : 'bg-faixa text-texto2'
            }
          >
            {stage.active
              ? ptBR.settings.pipeline.active
              : ptBR.settings.users.inactive}
          </Tag>
          {editable ? (
            <>
              {!stage.system_kind ? (
                <form
                  className="flex items-center gap-2"
                  method="post"
                  onSubmit={activeOnSubmit}
                >
                  <Checkbox
                    defaultChecked={stage.active}
                    id={`stage-active-${stage.id}`}
                    name="active"
                    value="true"
                  />
                  <Label htmlFor={`stage-active-${stage.id}`}>
                    {ptBR.settings.pipeline.active}
                  </Label>
                  <Button
                    disabled={activePending}
                    size="sm"
                    type="submit"
                    variant="secondary"
                  >
                    {ptBR.settings.pipeline.saveStage}
                  </Button>
                </form>
              ) : null}
              {!stage.system_kind ? (
                <form method="post" onSubmit={deleteOnSubmit}>
                  <Button
                    disabled={deletePending}
                    size="sm"
                    type="submit"
                    className="text-alerta"
                    variant="secondary"
                  >
                    {ptBR.settings.pipeline.deleteStage}
                  </Button>
                </form>
              ) : null}
              <div className="flex gap-1">
                <form method="post" onSubmit={moveOnSubmit}>
                  <input name="direction" type="hidden" value="up" />
                  <Button
                    aria-label={`${ptBR.settings.pipeline.moveUp}: ${stage.name}`}
                    disabled={movePending || index === 0}
                    size="sm"
                    type="submit"
                    variant="secondary"
                  >
                    ↑
                  </Button>
                </form>
                <form method="post" onSubmit={moveOnSubmit}>
                  <input name="direction" type="hidden" value="down" />
                  <Button
                    aria-label={`${ptBR.settings.pipeline.moveDown}: ${stage.name}`}
                    disabled={movePending || index === stageCount - 1}
                    size="sm"
                    type="submit"
                    variant="secondary"
                  >
                    ↓
                  </Button>
                </form>
              </div>
            </>
          ) : null}
        </div>
      </div>
      <div className="mt-2 space-y-1">
        <SettingsActionMessage
          state={renameState}
          successMessage={ptBR.settings.pipeline.stageSaved}
        />
        <SettingsActionMessage
          state={activeState}
          successMessage={ptBR.settings.pipeline.saved}
        />
        <SettingsActionMessage
          state={deleteState}
          successMessage={ptBR.settings.pipeline.stageDeleted}
        />
        <SettingsActionMessage
          state={moveState}
          successMessage={ptBR.settings.pipeline.stageReordered}
        />
      </div>
    </li>
  );
}

function PipelineStageSection({
  phase,
  stages,
  editable,
}: {
  phase: PipelinePhase;
  stages: PipelineStage[];
  editable: boolean;
}) {
  const [state, onSubmit, pending] = useFormAction(
    addPipelineStageAction.bind(null, phase),
    { resetOnSuccess: true },
  );
  const title =
    phase === 'presales'
      ? ptBR.settings.pipeline.presales
      : ptBR.settings.pipeline.sales;

  return (
    <section className="space-y-4">
      <h2 className="text-[15px] font-semibold leading-[1.35] text-marinho">
        {title}
      </h2>
      {stages.length > 0 ? (
        <ol className="space-y-3">
          {stages.map((stage, index) => (
            <PipelineStageRow
              editable={editable}
              index={index}
              key={JSON.stringify(stage)}
              phase={phase}
              stage={stage}
              stageCount={stages.length}
            />
          ))}
        </ol>
      ) : (
        <p className="text-sm text-texto2">{ptBR.settings.pipeline.noStages}</p>
      )}
      {editable ? (
        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          method="post"
          onSubmit={onSubmit}
        >
          <div className="flex flex-1 flex-col gap-2">
            <Label htmlFor={`new-stage-${phase}`}>
              {ptBR.settings.pipeline.stageName}
            </Label>
            <Input id={`new-stage-${phase}`} name="name" required type="text" />
          </div>
          <Button disabled={pending} type="submit">
            {ptBR.settings.pipeline.addStage}
          </Button>
          <div className="sm:col-span-2">
            <SettingsActionMessage
              state={state}
              successMessage={ptBR.settings.pipeline.stageSaved}
            />
          </div>
        </form>
      ) : null}
    </section>
  );
}

function AutoLostDaysCard({
  autoLostDays,
  editable,
}: {
  autoLostDays: number;
  editable: boolean;
}) {
  const [state, onSubmit, pending] = useFormAction(saveAutoLostDaysAction);

  return (
    <Card className="rounded-card border-fio bg-branco">
      <CardHeader>
        <CardTitle className="text-[15px] font-semibold leading-[1.35]">
          {ptBR.settings.pipeline.autoLost}
        </CardTitle>
        <CardDescription className="text-[13px] text-texto2">
          {ptBR.settings.pipeline.autoLostDescription.replace(
            '{days}',
            String(autoLostDays),
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="flex flex-col gap-4 sm:flex-row sm:items-end"
          method="post"
          onSubmit={onSubmit}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="auto-lost-days">
              {ptBR.settings.pipeline.autoLostDays}
            </Label>
            <Input
              defaultValue={autoLostDays}
              disabled={!editable}
              id="auto-lost-days"
              max={90}
              min={1}
              name="auto_lost_days"
              required
              type="number"
            />
          </div>
          {editable ? (
            <Button disabled={pending} type="submit">
              {ptBR.settings.pipeline.saveSettings}
            </Button>
          ) : null}
          <SettingsActionMessage
            state={state}
            successMessage={ptBR.settings.pipeline.saved}
          />
        </form>
      </CardContent>
    </Card>
  );
}

export function PipelineSettings({
  stages,
  autoLostDays,
  canEditStages,
  canEditSettings,
}: {
  stages: PipelineStage[];
  autoLostDays: number;
  canEditStages: boolean;
  canEditSettings: boolean;
}) {
  const presalesStages = stages.filter((stage) => stage.phase === 'presales');
  const salesStages = stages.filter((stage) => stage.phase === 'sales');

  return (
    <div className="space-y-8">
      <AutoLostDaysCard
        autoLostDays={autoLostDays}
        editable={canEditSettings}
        key={autoLostDays}
      />
      <PipelineStageSection
        editable={canEditStages}
        phase="presales"
        stages={presalesStages}
      />
      <PipelineStageSection
        editable={canEditStages}
        phase="sales"
        stages={salesStages}
      />
    </div>
  );
}
