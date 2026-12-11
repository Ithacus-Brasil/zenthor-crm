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
import { Label } from '@/components/ui/label';
import {
  addPipelineStageAction,
  deletePipelineStageAction,
  movePipelineStageAction,
  saveAutoLostDaysAction,
  setPipelineStageActiveAction,
  updatePipelineStageAction,
} from '@/app/(app)/configuracoes/pipeline-actions';
import { SettingsActionMessage } from '@/components/settings/settings-action-message';
import { useSettingsFormAction } from '@/components/settings/use-settings-form-action';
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
  const [renameState, renameOnSubmit, renamePending] = useSettingsFormAction(
    updatePipelineStageAction.bind(null, stage.id),
  );
  const [activeState, activeOnSubmit, activePending] =
    useSettingsFormAction(
      setPipelineStageActiveAction.bind(null, stage.id),
    );
  const [deleteState, deleteOnSubmit, deletePending] =
    useSettingsFormAction(
      deletePipelineStageAction.bind(null, stage.id),
    );
  const [moveState, moveOnSubmit, movePending] = useSettingsFormAction(
    movePipelineStageAction.bind(null, phase, stage.id),
  );

  return (
    <li className="rounded-lg border border-neutral-200 bg-white p-4">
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
            <Button disabled={renamePending} type="submit" variant="outline">
              {ptBR.settings.pipeline.saveStage}
            </Button>
          ) : null}
          {stage.system_kind ? (
            <span className="inline-flex h-10 items-center rounded-full bg-neutral-100 px-3 text-sm text-neutral-700">
              {ptBR.settings.pipeline.system}
            </span>
          ) : null}
        </form>
        <div className="flex flex-wrap items-center gap-3">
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
                    variant="outline"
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
                    variant="destructive"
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
                    variant="outline"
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
                    variant="outline"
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
  const [state, onSubmit, pending] = useSettingsFormAction(
    addPipelineStageAction.bind(null, phase),
  );
  const title =
    phase === 'presales'
      ? ptBR.settings.pipeline.presales
      : ptBR.settings.pipeline.sales;

  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold text-neutral-950">{title}</h2>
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
        <p className="text-sm text-neutral-600">
          {ptBR.settings.pipeline.noStages}
        </p>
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
            <Input
              id={`new-stage-${phase}`}
              name="name"
              required
              type="text"
            />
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
  const [state, onSubmit, pending] = useSettingsFormAction(
    saveAutoLostDaysAction,
  );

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
  const presalesStages = stages.filter(
    (stage) => stage.phase === 'presales',
  );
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
