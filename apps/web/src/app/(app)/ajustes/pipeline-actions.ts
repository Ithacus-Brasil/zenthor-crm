'use server';

import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/lib/auth/current-user';
import {
  activeStatusSchema,
  autoLostDaysSchema,
  lostReasonSchema,
  pipelineAlertFieldSchema,
  pipelineAlertMinutesSchema,
  pipelinePhaseSchema,
  pipelineStageNameSchema,
  settingsRecordIdSchema,
  stageMoveRuleInputSchema,
  sourceDetailSchema,
  sourceTypeSchema,
  tagSchema,
} from '@/lib/settings/schemas';
import { createClient } from '@/lib/supabase/server';
import { ptBR } from '@/lib/i18n/pt-BR';
import type { SettingsActionState } from './actions';

async function checkPermission(permission: string, message: string) {
  const user = await getCurrentUser();

  if (!user.permissions.includes(permission)) {
    return { user, error: message };
  }

  return { user, error: null };
}

function getFirstIssue(
  error: { issues: { message: string }[] } | undefined,
  fallback: string,
) {
  return error?.issues[0]?.message ?? fallback;
}

export async function addPipelineStageAction(
  phase: string,
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const { error: permissionError } = await checkPermission(
    'stages.edit',
    ptBR.settings.pipeline.noStagesPermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  const phaseResult = pipelinePhaseSchema.safeParse(phase);
  const stageResult = pipelineStageNameSchema.safeParse(
    Object.fromEntries(formData),
  );

  if (!phaseResult.success) {
    return {
      error: getFirstIssue(
        phaseResult.error,
        ptBR.settings.validation.invalidPipelinePhase,
      ),
    };
  }

  if (!stageResult.success) {
    return {
      error: getFirstIssue(
        stageResult.error,
        ptBR.settings.pipeline.stageError,
      ),
    };
  }

  const supabase = await createClient();
  const { data: lastStage, error: positionError } = await supabase
    .from('pipeline_stages')
    .select('position')
    .eq('phase', phaseResult.data)
    .order('position', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (positionError) {
    return { error: ptBR.settings.pipeline.stageError };
  }

  const { error } = await supabase.from('pipeline_stages').insert({
    name: stageResult.data.name,
    phase: phaseResult.data,
    position: (lastStage?.position ?? 0) + 1,
  });

  if (error) {
    return { error: ptBR.settings.pipeline.stageError };
  }

  revalidatePath('/ajustes/pipeline');
  return { ok: true };
}

export async function updatePipelineStageAction(
  stageId: string,
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const { error: permissionError } = await checkPermission(
    'stages.edit',
    ptBR.settings.pipeline.noStagesPermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  const idResult = settingsRecordIdSchema.safeParse(stageId);
  const stageResult = pipelineStageNameSchema.safeParse(
    Object.fromEntries(formData),
  );

  if (!idResult.success || !stageResult.success) {
    return {
      error: !idResult.success
        ? getFirstIssue(idResult.error, ptBR.settings.pipeline.stageError)
        : getFirstIssue(stageResult.error, ptBR.settings.pipeline.stageError),
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('pipeline_stages')
    .update({ name: stageResult.data.name })
    .eq('id', idResult.data)
    .select('id')
    .maybeSingle();

  if (error || !data) {
    return { error: ptBR.settings.pipeline.stageError };
  }

  revalidatePath('/ajustes/pipeline');
  return { ok: true };
}

export async function setPipelineStageActiveAction(
  stageId: string,
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const { error: permissionError } = await checkPermission(
    'stages.edit',
    ptBR.settings.pipeline.noStagesPermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  const idResult = settingsRecordIdSchema.safeParse(stageId);
  const activeResult = activeStatusSchema.safeParse(
    Object.fromEntries(formData),
  );

  if (!idResult.success || !activeResult.success) {
    return {
      error: !idResult.success
        ? getFirstIssue(idResult.error, ptBR.settings.pipeline.stageError)
        : getFirstIssue(activeResult.error, ptBR.settings.pipeline.stageError),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('pipeline_stages')
    .update({ active: activeResult.data.active })
    .eq('id', idResult.data);

  if (error) {
    return { error: ptBR.settings.pipeline.stageError };
  }

  revalidatePath('/ajustes/pipeline');
  return { ok: true };
}

export async function deletePipelineStageAction(
  stageId: string,
  _previousState: SettingsActionState,
  _formData: FormData,
): Promise<SettingsActionState> {
  const { error: permissionError } = await checkPermission(
    'stages.edit',
    ptBR.settings.pipeline.noStagesPermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  void _previousState;
  void _formData;

  const idResult = settingsRecordIdSchema.safeParse(stageId);

  if (!idResult.success) {
    return {
      error: getFirstIssue(idResult.error, ptBR.settings.pipeline.stageError),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('pipeline_stages')
    .delete()
    .eq('id', idResult.data);

  if (error) {
    return { error: ptBR.settings.pipeline.stageDeleteError };
  }

  revalidatePath('/ajustes/pipeline');
  return { ok: true };
}

export async function reorderPipelineStagesAction(
  phase: string,
  ids: string[],
): Promise<SettingsActionState> {
  const { error: permissionError } = await checkPermission(
    'stages.edit',
    ptBR.settings.pipeline.noStagesPermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  const phaseResult = pipelinePhaseSchema.safeParse(phase);

  if (!phaseResult.success) {
    return {
      error: getFirstIssue(
        phaseResult.error,
        ptBR.settings.validation.invalidPipelinePhase,
      ),
    };
  }

  if (
    !Array.isArray(ids) ||
    ids.some((id) => !settingsRecordIdSchema.safeParse(id).success)
  ) {
    return {
      error: ptBR.settings.pipeline.stageOrderError,
    };
  }

  const supabase = await createClient();
  const { data: stages, error: stagesError } = await supabase
    .from('pipeline_stages')
    .select('id')
    .eq('phase', phaseResult.data);

  if (stagesError || !stages) {
    return { error: ptBR.settings.pipeline.stageOrderError };
  }

  const requestedIds = new Set(ids);
  if (
    ids.length !== stages.length ||
    requestedIds.size !== ids.length ||
    stages.some(({ id }) => !requestedIds.has(id))
  ) {
    return { error: ptBR.settings.pipeline.stageOrderError };
  }

  const { error } = await supabase.rpc('reorder_pipeline_stages', {
    p_phase: phaseResult.data,
    p_ids: ids,
  });

  if (error) {
    return { error: ptBR.settings.pipeline.stageOrderError };
  }

  revalidatePath('/ajustes/pipeline');
  return { ok: true };
}

export async function saveAutoLostDaysAction(
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const { user, error: permissionError } = await checkPermission(
    'settings.edit',
    ptBR.settings.pipeline.noSettingsPermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  const result = autoLostDaysSchema.safeParse(Object.fromEntries(formData));

  if (!result.success) {
    return {
      error: getFirstIssue(result.error, ptBR.settings.pipeline.settingsError),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('app_settings')
    .update({
      auto_lost_days: result.data.auto_lost_days,
      updated_by: user.id,
    })
    .eq('id', 1);

  if (error) {
    return { error: ptBR.settings.pipeline.settingsError };
  }

  revalidatePath('/ajustes/pipeline');
  return { ok: true };
}

export async function savePipelineAlertMinutesAction(
  field: 'qualified_alert_minutes' | 'unanswered_alert_minutes',
  _prev: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const { user, error: permissionError } = await checkPermission(
    'settings.edit',
    ptBR.settings.pipeline.noSettingsPermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  const fieldResult = pipelineAlertFieldSchema.safeParse(field);
  const result = pipelineAlertMinutesSchema.safeParse(
    Object.fromEntries(formData),
  );

  if (!fieldResult.success) {
    return { error: ptBR.settings.pipeline.settingsError };
  }
  if (!result.success) {
    return {
      error: getFirstIssue(result.error, ptBR.settings.pipeline.settingsError),
    };
  }

  const update =
    fieldResult.data === 'qualified_alert_minutes'
      ? {
          qualified_alert_minutes: result.data.minutes,
          updated_by: user.id,
        }
      : {
          unanswered_alert_minutes: result.data.minutes,
          updated_by: user.id,
        };
  const supabase = await createClient();
  const { error } = await supabase
    .from('app_settings')
    .update(update)
    .eq('id', 1);

  if (error) {
    return { error: ptBR.settings.pipeline.settingsError };
  }

  revalidatePath('/ajustes/pipeline');
  revalidatePath('/pipeline');
  return { ok: true };
}

export async function saveStageMoveRuleAction(
  ruleKey: string,
  stageId: string | null,
): Promise<SettingsActionState> {
  const { user, error: permissionError } = await checkPermission(
    'settings.edit',
    ptBR.settings.pipeline.automaticMoves.noPermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  const result = stageMoveRuleInputSchema.safeParse({
    rule_key: ruleKey,
    stage_id: stageId,
  });

  if (!result.success) {
    return {
      error: getFirstIssue(
        result.error,
        ptBR.settings.pipeline.automaticMoves.saveError,
      ),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('stage_move_rules')
    .update({
      stage_id: result.data.stage_id,
      updated_by: user.id,
    })
    .eq('rule_key', result.data.rule_key);

  if (error) {
    return { error: ptBR.settings.pipeline.automaticMoves.saveError };
  }

  revalidatePath('/ajustes/pipeline');
  return { ok: true };
}

export async function addLostReasonAction(
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const { error: permissionError } = await checkPermission(
    'settings.edit',
    ptBR.settings.lostReasons.noPermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  const result = lostReasonSchema.safeParse(Object.fromEntries(formData));

  if (!result.success) {
    return {
      error: getFirstIssue(result.error, ptBR.settings.lostReasons.addError),
    };
  }

  const supabase = await createClient();
  const { data: lastReason, error: positionError } = await supabase
    .from('lost_reasons')
    .select('position')
    .order('position', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (positionError) {
    return { error: ptBR.settings.lostReasons.addError };
  }

  const { error } = await supabase.from('lost_reasons').insert({
    ...result.data,
    position: (lastReason?.position ?? 0) + 1,
  });

  if (error) {
    return { error: ptBR.settings.lostReasons.addError };
  }

  revalidatePath('/ajustes/motivos-de-perda');
  return { ok: true };
}

export async function updateLostReasonAction(
  reasonId: string,
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const { error: permissionError } = await checkPermission(
    'settings.edit',
    ptBR.settings.lostReasons.noPermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  const idResult = settingsRecordIdSchema.safeParse(reasonId);
  const result = lostReasonSchema.safeParse(Object.fromEntries(formData));

  if (!idResult.success || !result.success) {
    return {
      error: !idResult.success
        ? getFirstIssue(idResult.error, ptBR.settings.lostReasons.saveError)
        : getFirstIssue(result.error, ptBR.settings.lostReasons.saveError),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('lost_reasons')
    .update(result.data)
    .eq('id', idResult.data);

  if (error) {
    return { error: ptBR.settings.lostReasons.saveError };
  }

  revalidatePath('/ajustes/motivos-de-perda');
  return { ok: true };
}

export async function setLostReasonActiveAction(
  reasonId: string,
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const { error: permissionError } = await checkPermission(
    'settings.edit',
    ptBR.settings.lostReasons.noPermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  const idResult = settingsRecordIdSchema.safeParse(reasonId);
  const activeResult = activeStatusSchema.safeParse(
    Object.fromEntries(formData),
  );

  if (!idResult.success || !activeResult.success) {
    return { error: ptBR.settings.lostReasons.statusError };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('lost_reasons')
    .update({ active: activeResult.data.active })
    .eq('id', idResult.data);

  if (error) {
    return { error: ptBR.settings.lostReasons.statusError };
  }

  revalidatePath('/ajustes/motivos-de-perda');
  return { ok: true };
}

export async function deleteLostReasonAction(
  reasonId: string,
  _previousState: SettingsActionState,
  _formData: FormData,
): Promise<SettingsActionState> {
  const { error: permissionError } = await checkPermission(
    'settings.edit',
    ptBR.settings.lostReasons.noPermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  void _previousState;
  void _formData;

  const idResult = settingsRecordIdSchema.safeParse(reasonId);

  if (!idResult.success) {
    return {
      error: getFirstIssue(
        idResult.error,
        ptBR.settings.lostReasons.deleteError,
      ),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('lost_reasons')
    .delete()
    .eq('id', idResult.data);

  if (error) {
    return { error: ptBR.settings.lostReasons.deleteError };
  }

  revalidatePath('/ajustes/motivos-de-perda');
  return { ok: true };
}

export async function addTagAction(
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const { error: permissionError } = await checkPermission(
    'templates.edit',
    ptBR.settings.tags.noPermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  const result = tagSchema.safeParse(Object.fromEntries(formData));

  if (!result.success) {
    return {
      error: getFirstIssue(result.error, ptBR.settings.tags.addError),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.from('tags').insert(result.data);

  if (error?.code === '23505') {
    return { error: ptBR.settings.tags.duplicate };
  }

  if (error) {
    return { error: ptBR.settings.tags.addError };
  }

  revalidatePath('/ajustes/etiquetas');
  return { ok: true };
}

export async function updateTagAction(
  tagId: string,
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const { error: permissionError } = await checkPermission(
    'templates.edit',
    ptBR.settings.tags.noPermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  const idResult = settingsRecordIdSchema.safeParse(tagId);
  const result = tagSchema.safeParse(Object.fromEntries(formData));

  if (!idResult.success || !result.success) {
    return {
      error: !idResult.success
        ? getFirstIssue(idResult.error, ptBR.settings.tags.saveError)
        : getFirstIssue(result.error, ptBR.settings.tags.saveError),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('tags')
    .update(result.data)
    .eq('id', idResult.data);

  if (error?.code === '23505') {
    return { error: ptBR.settings.tags.duplicate };
  }

  if (error) {
    return { error: ptBR.settings.tags.saveError };
  }

  revalidatePath('/ajustes/etiquetas');
  return { ok: true };
}

export async function deleteTagAction(
  tagId: string,
  _previousState: SettingsActionState,
  _formData: FormData,
): Promise<SettingsActionState> {
  const { error: permissionError } = await checkPermission(
    'templates.edit',
    ptBR.settings.tags.noPermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  void _previousState;
  void _formData;

  const idResult = settingsRecordIdSchema.safeParse(tagId);

  if (!idResult.success) {
    return {
      error: getFirstIssue(idResult.error, ptBR.settings.tags.deleteError),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('tags')
    .delete()
    .eq('id', idResult.data);

  if (error) {
    return { error: ptBR.settings.tags.deleteError };
  }

  revalidatePath('/ajustes/etiquetas');
  return { ok: true };
}

export async function addSourceDetailAction(
  sourceType: string,
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const { error: permissionError } = await checkPermission(
    'settings.edit',
    ptBR.settings.sources.noPermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  const typeResult = sourceTypeSchema.safeParse(sourceType);
  const result = sourceDetailSchema.safeParse(Object.fromEntries(formData));

  if (!typeResult.success || !result.success) {
    return {
      error: !typeResult.success
        ? getFirstIssue(typeResult.error, ptBR.settings.sources.addError)
        : getFirstIssue(result.error, ptBR.settings.sources.addError),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.from('source_details').insert({
    source_type: typeResult.data,
    label: result.data.label,
  });

  if (error) {
    return { error: ptBR.settings.sources.addError };
  }

  revalidatePath('/ajustes/origens');
  return { ok: true };
}

export async function updateSourceDetailAction(
  sourceId: string,
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const { error: permissionError } = await checkPermission(
    'settings.edit',
    ptBR.settings.sources.noPermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  const idResult = settingsRecordIdSchema.safeParse(sourceId);
  const result = sourceDetailSchema.safeParse(Object.fromEntries(formData));

  if (!idResult.success || !result.success) {
    return {
      error: !idResult.success
        ? getFirstIssue(idResult.error, ptBR.settings.sources.saveError)
        : getFirstIssue(result.error, ptBR.settings.sources.saveError),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('source_details')
    .update({ label: result.data.label })
    .eq('id', idResult.data);

  if (error) {
    return { error: ptBR.settings.sources.saveError };
  }

  revalidatePath('/ajustes/origens');
  return { ok: true };
}

export async function setSourceDetailActiveAction(
  sourceId: string,
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const { error: permissionError } = await checkPermission(
    'settings.edit',
    ptBR.settings.sources.noPermission,
  );

  if (permissionError) {
    return { error: permissionError };
  }

  const idResult = settingsRecordIdSchema.safeParse(sourceId);
  const activeResult = activeStatusSchema.safeParse(
    Object.fromEntries(formData),
  );

  if (!idResult.success || !activeResult.success) {
    return { error: ptBR.settings.sources.statusError };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('source_details')
    .update({ active: activeResult.data.active })
    .eq('id', idResult.data);

  if (error) {
    return { error: ptBR.settings.sources.statusError };
  }

  revalidatePath('/ajustes/origens');
  return { ok: true };
}
