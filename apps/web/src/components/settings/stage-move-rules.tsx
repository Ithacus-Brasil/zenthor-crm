'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { saveStageMoveRuleAction } from '@/app/(app)/ajustes/pipeline-actions';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';

type RuleKey =
  | 'new_contact'
  | 'ai_start'
  | 'ai_handoff'
  | 'visit_scheduled'
  | 'visit_attended'
  | 'visit_cancelled';

type PipelineStage = {
  id: string;
  name: string;
  phase: 'presales' | 'sales';
  position: number;
  system_kind: string | null;
  active: boolean;
};

type StageMoveRule = {
  rule_key: string;
  stage_id: string | null;
};

type StageMoveRulesProps = {
  canEditSettings: boolean;
  rules: StageMoveRule[];
  stages: PipelineStage[];
};

type RuleRowDefinition = {
  key: RuleKey;
  label: string;
  helper?: string;
};

const defaultValue = '__default__';

function sortStages(stages: PipelineStage[]) {
  return [...stages].sort(
    (left, right) =>
      left.position - right.position || left.id.localeCompare(right.id),
  );
}

function allowedStages(key: RuleKey, stages: PipelineStage[]) {
  const phase =
    key === 'new_contact' || key === 'ai_start' ? 'presales' : 'sales';
  const qualifiedStagePosition =
    phase === 'presales'
      ? stages.find(
          (stage) => stage.active && stage.system_kind === 'qualified',
        )?.position
      : undefined;
  return sortStages(
    stages.filter(
      (stage) =>
        stage.active &&
        stage.phase === phase &&
        (phase === 'presales'
          ? stage.system_kind !== 'qualified' &&
            stage.system_kind !== 'disqualified' &&
            (qualifiedStagePosition === undefined ||
              stage.position < qualifiedStagePosition)
          : stage.system_kind !== 'won' && stage.system_kind !== 'lost'),
    ),
  );
}

function defaultStage(key: RuleKey, stages: PipelineStage[]) {
  if (key === 'ai_handoff') {
    return allowedStages(key, stages)[0];
  }

  const systemKind: Record<Exclude<RuleKey, 'ai_handoff'>, string> = {
    new_contact: 'new_lead',
    ai_start: 'ai_handling',
    visit_scheduled: 'visit_scheduled',
    visit_attended: 'attended',
    visit_cancelled: 'negotiating',
  };
  return stages.find(
    (stage) =>
      stage.active &&
      stage.system_kind === systemKind[key as Exclude<RuleKey, 'ai_handoff'>],
  );
}

function effectiveStage(
  key: RuleKey,
  rules: StageMoveRule[],
  stages: PipelineStage[],
) {
  const configuredId = rules.find((rule) => rule.rule_key === key)?.stage_id;
  const allowed = allowedStages(key, stages);
  return (
    allowed.find((stage) => stage.id === configuredId) ??
    defaultStage(key, stages)
  );
}

function StagePicker({
  canEdit,
  defaultStageName,
  label,
  ruleKey,
  selectedStageId,
  stages,
}: {
  canEdit: boolean;
  defaultStageName: string;
  label: string;
  ruleKey: RuleKey;
  selectedStageId: string | undefined;
  stages: PipelineStage[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [value, setValue] = useState(selectedStageId ?? defaultValue);
  const stageOptions = allowedStages(ruleKey, stages);

  useEffect(() => {
    setValue(selectedStageId ?? defaultValue);
  }, [selectedStageId]);

  function save(nextValue: string) {
    const previousValue = value;
    setValue(nextValue);
    startTransition(async () => {
      try {
        const result = await saveStageMoveRuleAction(
          ruleKey,
          nextValue === defaultValue ? null : nextValue,
        );
        if (result?.error) {
          setValue(previousValue);
          notify.error(result.error);
          return;
        }

        notify.success(ptBR.settings.pipeline.automaticMoves.saved);
        router.refresh();
      } catch {
        setValue(previousValue);
        notify.error(ptBR.settings.pipeline.automaticMoves.saveError);
      }
    });
  }

  return (
    <div className="w-full md:w-72">
      <Select disabled={!canEdit || pending} onValueChange={save} value={value}>
        <SelectTrigger aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={defaultValue}>
            {ptBR.settings.pipeline.automaticMoves.defaultOption(
              defaultStageName,
            )}
          </SelectItem>
          {stageOptions.map((stage) => (
            <SelectItem key={stage.id} value={stage.id}>
              {stage.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function RuleRow({
  canEditSettings,
  definition,
  rules,
  stages,
}: {
  canEditSettings: boolean;
  definition: RuleRowDefinition;
  rules: StageMoveRule[];
  stages: PipelineStage[];
}) {
  const selectedStageId = (() => {
    const configuredId = rules.find(
      (rule) => rule.rule_key === definition.key,
    )?.stage_id;
    return allowedStages(definition.key, stages).some(
      (stage) => stage.id === configuredId,
    )
      ? (configuredId ?? undefined)
      : undefined;
  })();

  return (
    <div className="flex flex-col gap-2 border-t border-fio py-4 first:border-t-0 md:flex-row md:items-center md:justify-between">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-body text-marinho">{definition.label}</p>
        {definition.helper ? (
          <p className="text-meta text-texto2">{definition.helper}</p>
        ) : null}
      </div>
      <StagePicker
        canEdit={canEditSettings}
        defaultStageName={
          defaultStage(definition.key, stages)?.name ??
          ptBR.settings.pipeline.automaticMoves.unavailable
        }
        label={definition.label}
        ruleKey={definition.key}
        selectedStageId={selectedStageId}
        stages={stages}
      />
    </div>
  );
}

function ReadOnlyRuleRow({
  helper,
  label,
  stageName,
}: {
  helper: string;
  label: string;
  stageName: string;
}) {
  return (
    <div className="flex flex-col gap-2 border-t border-fio py-4 first:border-t-0 md:flex-row md:items-center md:justify-between">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-body text-marinho">{label}</p>
        <p className="text-meta text-texto2">{helper}</p>
      </div>
      <p className="w-full text-body text-texto2 md:w-72">{stageName}</p>
    </div>
  );
}

function FixedRuleRow({
  label,
  stageName,
  helper,
}: {
  label: string;
  stageName: string;
  helper?: string;
}) {
  return (
    <div className="flex flex-col gap-2 border-t border-fio py-4 first:border-t-0 md:flex-row md:items-center md:justify-between">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-body text-marinho">{label}</p>
        {helper ? <p className="text-meta text-texto2">{helper}</p> : null}
      </div>
      <div className="flex w-full items-center gap-2 md:w-72">
        <Badge variant="secondary">
          {ptBR.settings.pipeline.automaticMoves.fixed}
        </Badge>
        <span className="text-body text-marinho">{stageName}</span>
      </div>
    </div>
  );
}

export function StageMoveRules({
  canEditSettings,
  rules,
  stages,
}: StageMoveRulesProps) {
  const copy = ptBR.settings.pipeline.automaticMoves;
  const newContactRow: RuleRowDefinition = {
    key: 'new_contact',
    label: copy.rows.newContact,
  };
  const aiStartRow: RuleRowDefinition = {
    key: 'ai_start',
    label: copy.rows.aiStart,
  };
  const salesRows: RuleRowDefinition[] = [
    {
      key: 'ai_handoff',
      label: copy.rows.aiHandoff,
      helper: copy.helpers.aiHandoff,
    },
    { key: 'visit_scheduled', label: copy.rows.visitScheduled },
    { key: 'visit_attended', label: copy.rows.visitAttended },
    {
      key: 'visit_cancelled',
      label: copy.rows.visitCancelled,
      helper: copy.helpers.visitCancelled,
    },
  ];
  const stageName = (systemKind: string) =>
    stages.find((stage) => stage.system_kind === systemKind)?.name ??
    copy.unavailable;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <section aria-labelledby="stage-move-presales">
          <h4
            className="mb-1 text-section-title text-marinho"
            id="stage-move-presales"
          >
            {copy.presales}
          </h4>
          <RuleRow
            canEditSettings={canEditSettings}
            definition={newContactRow}
            rules={rules}
            stages={stages}
          />
          <ReadOnlyRuleRow
            helper={copy.helpers.sameRule}
            label={copy.rows.sellerStarts}
            stageName={
              effectiveStage('new_contact', rules, stages)?.name ??
              copy.unavailable
            }
          />
          <RuleRow
            canEditSettings={canEditSettings}
            definition={aiStartRow}
            rules={rules}
            stages={stages}
          />
          <FixedRuleRow
            label={copy.rows.qualified}
            stageName={stageName('qualified')}
          />
          <FixedRuleRow
            label={copy.rows.disqualified}
            stageName={stageName('disqualified')}
          />
        </section>
        <section aria-labelledby="stage-move-sales">
          <h4
            className="mb-1 text-section-title text-marinho"
            id="stage-move-sales"
          >
            {copy.sales}
          </h4>
          {salesRows.map((definition) => (
            <RuleRow
              canEditSettings={canEditSettings}
              definition={definition}
              key={definition.key}
              rules={rules}
              stages={stages}
            />
          ))}
          <FixedRuleRow label={copy.rows.won} stageName={stageName('won')} />
          <FixedRuleRow label={copy.rows.lost} stageName={stageName('lost')} />
          <FixedRuleRow
            helper={copy.helpers.autoLost}
            label={copy.rows.autoLost}
            stageName={stageName('lost')}
          />
        </section>
        <p className="text-meta text-texto2">
          {copy.note(stageName('negotiating'), stageName('attended'))}
        </p>
      </CardContent>
    </Card>
  );
}
