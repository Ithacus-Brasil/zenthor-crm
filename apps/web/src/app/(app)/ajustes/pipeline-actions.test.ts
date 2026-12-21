import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ptBR } from '@/lib/i18n/pt-BR';
import {
  reorderPipelineStagesAction,
  savePipelineAlertMinutesAction,
  saveStageMoveRuleAction,
  updateLostReasonAction,
} from './pipeline-actions';

const {
  createClient,
  getCurrentUser,
  lostUpdate,
  lostUpdateEq,
  pipelineRpc,
  revalidatePath,
  settingsUpdate,
  settingsUpdateEq,
  stageMoveRuleUpdate,
  stageMoveRuleUpdateEq,
  stageEq,
  stageResponse,
} = vi.hoisted(() => {
  const stageResponse: { data: { id: string }[] | null; error: Error | null } =
    { data: [], error: null };
  const stageEq = vi.fn(async () => ({
    data: stageResponse.data,
    error: stageResponse.error,
  }));
  const stageSelect = vi.fn(() => ({ eq: stageEq }));
  const lostUpdateEq = vi.fn(async () => ({ error: null }));
  const lostUpdate = vi.fn(() => ({ eq: lostUpdateEq }));
  const settingsUpdateEq = vi.fn(async () => ({ error: null }));
  const settingsUpdate = vi.fn(() => ({ eq: settingsUpdateEq }));
  const stageMoveRuleUpdateEq = vi.fn(async () => ({
    error: null as Error | null,
  }));
  const stageMoveRuleUpdate = vi.fn(() => ({
    eq: stageMoveRuleUpdateEq,
  }));
  const pipelineRpc = vi.fn(async () => ({ error: null }));
  const from = vi.fn((table: string) => {
    if (table === 'pipeline_stages') {
      return { select: stageSelect };
    }
    if (table === 'lost_reasons') {
      return { update: lostUpdate };
    }
    if (table === 'app_settings') {
      return { update: settingsUpdate };
    }
    if (table === 'stage_move_rules') {
      return { update: stageMoveRuleUpdate };
    }
    return {};
  });

  return {
    createClient: vi.fn(async () => ({ from, rpc: pipelineRpc })),
    from,
    getCurrentUser: vi.fn(),
    lostUpdate,
    lostUpdateEq,
    pipelineRpc,
    revalidatePath: vi.fn(),
    settingsUpdate,
    settingsUpdateEq,
    stageMoveRuleUpdate,
    stageMoveRuleUpdateEq,
    stageEq,
    stageResponse,
    stageSelect,
  };
});

vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/current-user', () => ({ getCurrentUser }));
vi.mock('@/lib/supabase/server', () => ({ createClient }));

const stageA = '11111111-1111-4111-8111-111111111111';
const stageB = '22222222-2222-4222-8222-222222222222';

beforeEach(() => {
  vi.clearAllMocks();
  getCurrentUser.mockResolvedValue({
    id: '33333333-3333-4333-8333-333333333333',
    permissions: ['stages.edit', 'settings.edit'],
  });
  stageResponse.data = [{ id: stageA }, { id: stageB }];
  stageResponse.error = null;
  stageEq.mockImplementation(async () => ({
    data: stageResponse.data,
    error: stageResponse.error,
  }));
  lostUpdateEq.mockResolvedValue({ error: null });
  settingsUpdate.mockClear();
  settingsUpdateEq.mockResolvedValue({ error: null });
  stageMoveRuleUpdateEq.mockResolvedValue({ error: null });
  pipelineRpc.mockResolvedValue({ error: null });
});

describe('reorderPipelineStagesAction', () => {
  it('requires stages.edit permission', async () => {
    getCurrentUser.mockResolvedValue({ id: 'user', permissions: [] });

    const result = await reorderPipelineStagesAction('presales', [stageA]);

    expect(result?.error).toBe(ptBR.settings.pipeline.noStagesPermission);
    expect(createClient).not.toHaveBeenCalled();
  });

  it('rejects an invalid phase', async () => {
    const result = await reorderPipelineStagesAction('other', [stageA]);

    expect(result?.error).toBe(ptBR.settings.validation.invalidPipelinePhase);
    expect(createClient).not.toHaveBeenCalled();
  });

  it('rejects an ID set that differs from the current phase stages', async () => {
    const result = await reorderPipelineStagesAction('presales', [stageA]);

    expect(result?.error).toBe(ptBR.settings.pipeline.stageOrderError);
    expect(pipelineRpc).not.toHaveBeenCalled();
  });

  it('rejects duplicate IDs', async () => {
    const result = await reorderPipelineStagesAction('presales', [
      stageA,
      stageA,
    ]);

    expect(result?.error).toBe(ptBR.settings.pipeline.stageOrderError);
    expect(pipelineRpc).not.toHaveBeenCalled();
  });

  it('calls the RPC with the requested order', async () => {
    const result = await reorderPipelineStagesAction('presales', [
      stageB,
      stageA,
    ]);

    expect(result).toEqual({ ok: true });
    expect(pipelineRpc).toHaveBeenCalledWith('reorder_pipeline_stages', {
      p_phase: 'presales',
      p_ids: [stageB, stageA],
    });
    expect(revalidatePath).toHaveBeenCalledWith('/ajustes/pipeline');
  });
});

describe('updateLostReasonAction', () => {
  it('stores an empty recovery delay as null', async () => {
    const formData = new FormData();
    formData.set('label', 'Preço');
    formData.set('recovery_delay_days', '');

    const result = await updateLostReasonAction(stageA, null, formData);

    expect(result).toEqual({ ok: true });
    expect(lostUpdate).toHaveBeenCalledWith({
      label: 'Preço',
      recovery_delay_days: null,
    });
  });
});

describe('savePipelineAlertMinutesAction', () => {
  it('requires settings.edit permission', async () => {
    getCurrentUser.mockResolvedValue({ id: 'seller', permissions: [] });
    const formData = new FormData();
    formData.set('minutes', '60');

    const result = await savePipelineAlertMinutesAction(
      'qualified_alert_minutes',
      null,
      formData,
    );

    expect(result?.error).toBe(ptBR.settings.pipeline.noSettingsPermission);
    expect(createClient).not.toHaveBeenCalled();
  });

  it('rejects values outside the supported range', async () => {
    const formData = new FormData();
    formData.set('minutes', '10081');

    const result = await savePipelineAlertMinutesAction(
      'unanswered_alert_minutes',
      null,
      formData,
    );

    expect(result?.error).toBe(
      ptBR.settings.validation.pipelineAlertMinutesInvalid,
    );
    expect(settingsUpdate).not.toHaveBeenCalled();
  });

  it.each([
    {
      field: 'qualified_alert_minutes' as const,
      update: {
        qualified_alert_minutes: 45,
        updated_by: '33333333-3333-4333-8333-333333333333',
      },
    },
    {
      field: 'unanswered_alert_minutes' as const,
      update: {
        unanswered_alert_minutes: 45,
        updated_by: '33333333-3333-4333-8333-333333333333',
      },
    },
  ])(
    'saves the selected $field threshold and revalidates settings and pipeline',
    async ({ field, update }) => {
      const formData = new FormData();
      formData.set('minutes', '45');

      const result = await savePipelineAlertMinutesAction(
        field,
        null,
        formData,
      );

      expect(result).toEqual({ ok: true });
      expect(settingsUpdate).toHaveBeenCalledWith(update);
      expect(settingsUpdateEq).toHaveBeenCalledWith('id', 1);
      expect(revalidatePath).toHaveBeenCalledWith('/ajustes/pipeline');
      expect(revalidatePath).toHaveBeenCalledWith('/pipeline');
    },
  );
});

describe('saveStageMoveRuleAction', () => {
  it('requires settings.edit permission', async () => {
    getCurrentUser.mockResolvedValue({ id: 'user', permissions: [] });

    const result = await saveStageMoveRuleAction('ai_start', stageA);

    expect(result?.error).toBe(
      ptBR.settings.pipeline.automaticMoves.noPermission,
    );
    expect(createClient).not.toHaveBeenCalled();
  });

  it('rejects invalid rule keys and stage IDs', async () => {
    expect(
      (await saveStageMoveRuleAction('other', stageA))?.error,
    ).toBeTruthy();
    expect(
      (await saveStageMoveRuleAction('ai_start', 'invalid'))?.error,
    ).toBeTruthy();
    expect(createClient).not.toHaveBeenCalled();
  });

  it('stores the selected stage and allows the default destination', async () => {
    expect(await saveStageMoveRuleAction('ai_start', stageA)).toEqual({
      ok: true,
    });
    expect(stageMoveRuleUpdate).toHaveBeenCalledWith({
      stage_id: stageA,
      updated_by: '33333333-3333-4333-8333-333333333333',
    });
    expect(stageMoveRuleUpdateEq).toHaveBeenCalledWith('rule_key', 'ai_start');

    expect(await saveStageMoveRuleAction('visit_cancelled', null)).toEqual({
      ok: true,
    });
    expect(stageMoveRuleUpdate).toHaveBeenLastCalledWith({
      stage_id: null,
      updated_by: '33333333-3333-4333-8333-333333333333',
    });
    expect(revalidatePath).toHaveBeenCalledWith('/ajustes/pipeline');
  });

  it('returns an error when the database rejects an update', async () => {
    stageMoveRuleUpdateEq.mockResolvedValueOnce({
      error: new Error('not allowed'),
    });

    expect(await saveStageMoveRuleAction('ai_start', stageA)).toEqual({
      error: ptBR.settings.pipeline.automaticMoves.saveError,
    });
  });
});
