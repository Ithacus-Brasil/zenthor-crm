import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ptBR } from '@/lib/i18n/pt-BR';
import {
  reorderPipelineStagesAction,
  updateLostReasonAction,
} from './pipeline-actions';

const {
  createClient,
  getCurrentUser,
  lostUpdate,
  lostUpdateEq,
  pipelineRpc,
  revalidatePath,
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
  const pipelineRpc = vi.fn(async () => ({ error: null }));
  const from = vi.fn((table: string) => {
    if (table === 'pipeline_stages') {
      return { select: stageSelect };
    }
    if (table === 'lost_reasons') {
      return { update: lostUpdate };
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
