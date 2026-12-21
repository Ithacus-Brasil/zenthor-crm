import {
  generateFollowUp,
  getAiModels,
  GuardedLlm,
  aiMayAct,
} from '@zenthor/ai';
import type { AiGuardState, LlmProvider } from '@zenthor/ai';
import type { Logger } from 'pino';
import type { Pool } from 'pg';
import type { WorkerConfig } from '../config.js';
import { loadAgentInputs, loadConversationInputs } from '../ai/agent-data.js';
import { createAiProvider } from '../ai/provider.js';
import { PgUsageRecorder } from '../ai/pg-recorder.js';
import type { JobHandler } from './runner.js';

type FollowUpTaskRow = {
  id: string;
  contact_id: string;
  title: string;
  dedupe_key: string | null;
  cadence_total_steps: number | null;
  suggested_message: string;
  is_demo: boolean;
  anonymized_at: Date | string | null;
  opt_out: boolean;
  seller_full_name: string | null;
  ai_written: boolean;
  template: string;
  conversation_id: string | null;
  stage_system_kind: string | null;
};

type GuardRow = {
  enabled: boolean;
  ai_paused: boolean;
  inbox: 'sales' | 'other';
  assignee_kind: 'none' | 'ai' | 'user';
  opt_out: boolean;
  is_demo: boolean;
  anonymized_at: Date | string | null;
  contact_disqualified: boolean;
};

type FollowUpDraftHandlerOptions = {
  createProvider?: (config: WorkerConfig) => LlmProvider | null;
  now?: () => Date;
};

function taskStep(task: FollowUpTaskRow): {
  step: number;
  totalSteps: number;
} | null {
  const dedupeStep = task.dedupe_key?.match(/^cadence:.+:(\d+)$/u)?.[1];
  const titleMatch = task.title.match(/^Follow-up\s+(\d+)\s+de\s+(\d+)/iu);
  const step = Number(dedupeStep ?? titleMatch?.[1]);
  const totalSteps = Number(task.cadence_total_steps ?? titleMatch?.[2]);
  if (
    !Number.isInteger(step) ||
    !Number.isInteger(totalSteps) ||
    step < 1 ||
    totalSteps < step
  ) {
    return null;
  }
  return { step, totalSteps };
}

async function loadTask(
  pool: Pool,
  taskId: string,
): Promise<FollowUpTaskRow | null> {
  const { rows } = await pool.query<FollowUpTaskRow>(
    `select task.id, task.contact_id, task.title, task.dedupe_key,
            cadence.total_steps as cadence_total_steps,
            task.suggested_message, contact.is_demo,
            contact.anonymized_at, contact.opt_out,
            (
              select stage.system_kind::text
              from public.pipeline_stages as stage
              where stage.id = contact.stage_id
            ) as stage_system_kind,
            seller.full_name as seller_full_name,
            automation.ai_written, automation.template,
            sales_conversation.id as conversation_id
     from public.tasks as task
     join public.contacts as contact on contact.id = task.contact_id
     left join public.cadence_runs as cadence
       on cadence.id = task.cadence_run_id
     left join public.profiles as seller on seller.id = task.assignee_id
     join public.automation_messages as automation
       on automation.code = 'M9'::public.automation_code
     left join lateral (
       select conversation.id
       from public.conversations as conversation
       where conversation.contact_id = contact.id
         and conversation.inbox = 'sales'::public.inbox_kind
       order by conversation.last_message_at desc nulls last,
                conversation.updated_at desc,
                conversation.created_at desc
       limit 1
     ) as sales_conversation on true
     where task.id = $1
       and task.status = 'open'::public.task_status
       and task.origin = 'cadence'::public.task_origin
       and task.suggested_message = automation.template`,
    [taskId],
  );
  return rows[0] ?? null;
}

async function loadGuardState(
  pool: Pool,
  conversationId: string,
): Promise<AiGuardState | null> {
  const { rows } = await pool.query<GuardRow>(
    `select settings.enabled,
            conversation.ai_paused,
            conversation.inbox,
            contact.assignee_kind,
            contact.opt_out,
            contact.is_demo,
            contact.anonymized_at,
            exists (
              select 1
              from public.pipeline_stages as stage
              where stage.id = contact.stage_id
                and stage.system_kind = 'disqualified'
            ) as contact_disqualified
     from public.conversations as conversation
     join public.contacts as contact on contact.id = conversation.contact_id
     cross join public.ai_settings as settings
     where conversation.id = $1
       and settings.id = 1`,
    [conversationId],
  );
  const row = rows[0];
  if (!row || row.anonymized_at !== null) return null;
  return {
    aiEnabled: row.enabled,
    conversationAiPaused: row.ai_paused,
    inbox: row.inbox === 'other' ? 'others' : 'sales',
    assigneeKind: row.assignee_kind,
    optOut: row.opt_out,
    isDemo: row.is_demo,
    contactDisqualified: row.contact_disqualified,
  };
}

function firstName(fullName: string | null): string | null {
  return fullName?.trim().split(/\s+/u, 1)[0] || null;
}

function warn(logger: Logger, reason: string): void {
  logger.warn({ reason }, 'AI follow-up draft skipped');
}

export function createFollowUpDraftHandler({
  createProvider = createAiProvider,
  now = () => new Date(),
}: FollowUpDraftHandlerOptions = {}): JobHandler {
  return async (job, { logger, pool, config }) => {
    if (!config?.OPENAI_API_KEY?.trim()) {
      warn(logger, 'missing_api_key');
      return;
    }

    const payload = job.payload;
    const taskId =
      typeof payload === 'object' && payload !== null && 'taskId' in payload
        ? payload.taskId
        : null;
    if (typeof taskId !== 'string' || !taskId) {
      throw new Error('Invalid ai.follow_up_draft payload.');
    }

    let provider: LlmProvider | null;
    try {
      provider = createProvider(config);
    } catch {
      warn(logger, 'provider_unavailable');
      return;
    }
    if (!provider) {
      warn(logger, 'provider_unavailable');
      return;
    }

    const task = await loadTask(pool, taskId);
    if (!task) {
      warn(logger, 'task_not_eligible');
      return;
    }
    if (task.stage_system_kind === 'disqualified') {
      warn(logger, 'disqualified_stage');
      return;
    }
    if (task.is_demo) {
      warn(logger, 'demo_contact');
      return;
    }
    if (task.anonymized_at !== null) {
      warn(logger, 'anonymized_contact');
      return;
    }
    if (task.opt_out) {
      warn(logger, 'opted_out');
      return;
    }
    if (!task.ai_written) {
      warn(logger, 'ai_writing_disabled');
      return;
    }
    if (!task.conversation_id) {
      warn(logger, 'sales_conversation_missing');
      return;
    }

    let guardState: AiGuardState | null;
    try {
      guardState = await loadGuardState(pool, task.conversation_id);
    } catch {
      warn(logger, 'guard_state_unavailable');
      return;
    }
    let guardDecision: ReturnType<typeof aiMayAct>;
    try {
      guardDecision = aiMayAct('follow_up', guardState);
    } catch {
      warn(logger, 'guard_state_missing');
      return;
    }
    if (!guardDecision.allowed) {
      warn(logger, guardDecision.reason);
      return;
    }

    const step = taskStep(task);
    if (!step) {
      warn(logger, 'cadence_step_missing');
      return;
    }

    const agentInputs = await loadAgentInputs(pool, now());
    const conversationInputs = await loadConversationInputs(
      pool,
      task.conversation_id,
      agentInputs.inventory,
      config,
    );
    const models = getAiModels({
      AI_CHAT_MODEL: config.AI_CHAT_MODEL,
      AI_TRANSCRIBE_MODEL: config.AI_TRANSCRIBE_MODEL,
    });
    const llm = new GuardedLlm(provider, new PgUsageRecorder(pool));
    const result = await generateFollowUp(
      llm,
      {
        purpose: 'follow_up',
        mode: 'live',
        conversationId: task.conversation_id,
        aiTurnId: null,
        userId: null,
        loadGuardState: () => loadGuardState(pool, task.conversation_id!),
      },
      {
        ...step,
        store: agentInputs.config.store.name,
        sellerFirstName: firstName(task.seller_full_name),
        contact: conversationInputs.contact,
        modelLabel: conversationInputs.contact.modelInterest?.label ?? null,
        template: task.template,
        history: conversationInputs.history,
        chatModel: models.chatModel,
      },
    );
    if ('error' in result) {
      warn(logger, result.error);
      return;
    }

    const update = await pool.query(
      `update public.tasks
       set suggested_message = $1,
           updated_at = pg_catalog.now()
       where id = $2
         and status = 'open'::public.task_status
         and origin = 'cadence'::public.task_origin
         and suggested_message = $3
         and exists (
           select 1
           from public.automation_messages as automation
           where automation.code = 'M9'::public.automation_code
             and automation.ai_written
             and automation.template = $3
         )`,
      [result.text, task.id, task.template],
    );
    if (update.rowCount === 0) {
      warn(logger, 'task_changed_before_update');
    }
  };
}
