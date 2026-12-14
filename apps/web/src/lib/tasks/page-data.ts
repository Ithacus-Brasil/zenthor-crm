import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@zenthor/db';
import { TIMEZONE, zonedLocalDayKey } from '@zenthor/core';
import {
  loadAgendaPageData,
  loadVisitDialogData,
} from '@/lib/agenda/page-data';
import type { AgendaVisit, VisitDialogData } from '@/lib/agenda/page-data';
import type { PipelineLostReasonOption } from '@/lib/pipeline/page-data';
import { taskIdSchema } from '@/lib/tasks/schemas';
import {
  indexNextScheduledVisitTimes,
  preferredTaskConversationId,
} from '@/lib/tasks/tasks';

type TaskRow = Database['public']['Tables']['tasks']['Row'];

export type TaskContactDetails = {
  id: string;
  name: string | null;
  phone: string | null;
  modelId: string | null;
  modelName: string | null;
  modelLabel: string | null;
  stageId: string | null;
  stageName: string | null;
  stageEnteredAt: string | null;
  lostAt: string | null;
  assigneeKind: Database['public']['Enums']['assignee_kind'];
  assigneeId: string | null;
  assigneeName: string | null;
  conversationId: string | null;
  nextVisitAt: string | null;
  optOut: boolean;
};

export type TaskPageTask = Pick<
  TaskRow,
  | 'id'
  | 'title'
  | 'type'
  | 'contact_id'
  | 'assignee_id'
  | 'due_at'
  | 'priority'
  | 'status'
  | 'suggested_message'
  | 'origin'
  | 'completed_at'
  | 'variant_id'
> & {
  contact: TaskContactDetails | null;
  variant: { model: string; version: string | null; color: string } | null;
  assigneeName: string | null;
  conversationId: string | null;
  isFinalCadenceStep: boolean;
};

export type TaskPageData = {
  tasks: TaskPageTask[];
  visits: AgendaVisit[];
  visitDialogData: VisitDialogData;
  selectedTask: TaskPageTask | null;
  profiles: { id: string; fullName: string }[];
  canReassign: boolean;
  canViewAll: boolean;
  currentUserId: string;
  currentUserName: string;
  scope: 'minhas' | 'todas';
  lostReason: PipelineLostReasonOption | null;
  autoLostDays: number;
  storeName: string | null;
};

export type ContactTaskSummary = {
  open: Pick<
    TaskRow,
    'id' | 'title' | 'type' | 'origin' | 'due_at' | 'priority' | 'status'
  >[];
  done: Pick<
    TaskRow,
    | 'id'
    | 'title'
    | 'type'
    | 'origin'
    | 'due_at'
    | 'priority'
    | 'status'
    | 'completed_at'
  >[];
};

type ContactRow = Pick<
  Database['public']['Tables']['contacts']['Row'],
  | 'id'
  | 'name'
  | 'phone_e164'
  | 'model_interest_id'
  | 'stage_id'
  | 'stage_entered_at'
  | 'lost_at'
  | 'assignee_kind'
  | 'assignee_user_id'
  | 'opt_out'
>;

type ProfileRow = Pick<
  Database['public']['Tables']['profiles']['Row'],
  'id' | 'full_name' | 'active' | 'role_key'
>;

function contactDetails(
  contact: ContactRow | undefined,
  productNames: Map<string, string>,
  productLabels: Map<string, string>,
  stageNames: Map<string, string>,
  profileNames: Map<string, string>,
  conversationIds: Map<string, string>,
  nextVisitTimes: Map<string, string>,
): TaskContactDetails | null {
  if (!contact) return null;
  return {
    id: contact.id,
    name: contact.name,
    phone: contact.phone_e164,
    modelId: contact.model_interest_id,
    modelName: contact.model_interest_id
      ? (productNames.get(contact.model_interest_id) ?? null)
      : null,
    modelLabel: contact.model_interest_id
      ? (productLabels.get(contact.model_interest_id) ?? null)
      : null,
    stageId: contact.stage_id,
    stageName: contact.stage_id
      ? (stageNames.get(contact.stage_id) ?? null)
      : null,
    stageEnteredAt: contact.stage_entered_at,
    lostAt: contact.lost_at ?? null,
    assigneeKind: contact.assignee_kind,
    assigneeId: contact.assignee_user_id,
    assigneeName: contact.assignee_user_id
      ? (profileNames.get(contact.assignee_user_id) ?? null)
      : null,
    conversationId: conversationIds.get(contact.id) ?? null,
    nextVisitAt: nextVisitTimes.get(contact.id) ?? null,
    optOut: contact.opt_out,
  };
}

function mapTask(
  task: TaskRow,
  cadenceTotalSteps: Map<string, number>,
  contacts: Map<string, ContactRow>,
  productNames: Map<string, string>,
  productLabels: Map<string, string>,
  stageNames: Map<string, string>,
  profileNames: Map<string, string>,
  conversationIds: Map<string, string>,
  nextVisitTimes: Map<string, string>,
  variants: Map<
    string,
    { model: string; version: string | null; color: string }
  >,
): TaskPageTask {
  const contact = task.contact_id
    ? contactDetails(
        contacts.get(task.contact_id),
        productNames,
        productLabels,
        stageNames,
        profileNames,
        conversationIds,
        nextVisitTimes,
      )
    : null;
  const cadenceStep = task.dedupe_key
    ? /^cadence:([^:]+):([1-9]\d*)$/.exec(task.dedupe_key)
    : null;
  const cadenceStepNumber =
    task.origin === 'cadence' &&
    task.cadence_run_id &&
    cadenceStep?.[1] === task.cadence_run_id
      ? Number(cadenceStep[2])
      : null;
  const cadenceTotal = task.cadence_run_id
    ? cadenceTotalSteps.get(task.cadence_run_id)
    : undefined;
  return {
    id: task.id,
    title: task.title,
    type: task.type,
    contact_id: task.contact_id,
    assignee_id: task.assignee_id,
    due_at: task.due_at,
    priority: task.priority,
    status: task.status,
    suggested_message: task.suggested_message,
    origin: task.origin,
    completed_at: task.completed_at,
    variant_id: task.variant_id ?? null,
    contact,
    variant: task.variant_id ? (variants.get(task.variant_id) ?? null) : null,
    assigneeName: profileNames.get(task.assignee_id) ?? null,
    conversationId: contact?.conversationId ?? null,
    isFinalCadenceStep:
      cadenceStepNumber !== null && cadenceStepNumber === cadenceTotal,
  };
}

export async function loadTaskPageData(
  supabase: SupabaseClient<Database>,
  {
    currentUserId,
    currentUserName,
    canReassign,
    canViewAll,
    requestedScope,
    selectedTaskId,
    now = new Date(),
  }: {
    currentUserId: string;
    currentUserName: string;
    canReassign: boolean;
    canViewAll: boolean;
    requestedScope?: string;
    selectedTaskId?: string;
    now?: Date;
  },
): Promise<TaskPageData> {
  const scope = requestedScope === 'todas' && canViewAll ? 'todas' : 'minhas';
  const permissions = [
    ...(canReassign ? ['contacts.reassign'] : []),
    ...(canViewAll ? ['contacts.view_all'] : []),
  ];
  const agendaPromise = loadAgendaPageData(
    supabase,
    {
      view: 'day',
      date: zonedLocalDayKey(now, TIMEZONE),
      seller: scope === 'minhas' ? currentUserId : 'todos',
    },
    currentUserId,
    permissions,
  );
  const visitDialogPromise = loadVisitDialogData(
    supabase,
    currentUserId,
    permissions,
  );
  let taskQuery = supabase
    .from('tasks')
    .select('*')
    .eq('status', 'open')
    .order('due_at');
  if (scope === 'minhas')
    taskQuery = taskQuery.eq('assignee_id', currentUserId);
  const selectedId = taskIdSchema.safeParse(selectedTaskId);
  let selectedTaskQuery = selectedId.success
    ? supabase
        .from('tasks')
        .select('*')
        .eq('id', selectedId.data)
        .neq('status', 'cancelled')
    : null;
  if (scope === 'minhas' && selectedTaskQuery) {
    selectedTaskQuery = selectedTaskQuery.eq('assignee_id', currentUserId);
  }

  const [
    { data: taskRows, error: tasksError },
    { data: selectedRow, error: selectedError },
    { data: profileRows, error: profilesError },
    { data: lostReasonRow },
    { data: settingsRow },
    { data: storeSettingsRow },
    agendaData,
    visitDialogData,
  ] = await Promise.all([
    taskQuery,
    selectedTaskQuery
      ? selectedTaskQuery.maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase
      .from('profiles')
      .select('id, full_name, active, role_key')
      .order('full_name'),
    supabase
      .from('lost_reasons')
      .select('id, label, system_kind, recovery_delay_days, position')
      .eq('system_kind', 'stopped_responding')
      .eq('active', true)
      .maybeSingle(),
    supabase
      .from('app_settings')
      .select('auto_lost_days')
      .eq('id', 1)
      .maybeSingle(),
    supabase
      .from('store_settings')
      .select('store_name')
      .eq('id', 1)
      .maybeSingle(),
    agendaPromise,
    visitDialogPromise,
  ]);
  if (tasksError) throw tasksError;
  if (selectedError) throw selectedError;
  if (profilesError) throw profilesError;

  const tasks = (taskRows ?? []) as TaskRow[];
  const selectedTaskRow = selectedRow as TaskRow | null;
  const allTaskRows = selectedTaskRow
    ? [...tasks.filter(({ id }) => id !== selectedTaskRow.id), selectedTaskRow]
    : tasks;
  const visits = agendaData.visits.filter(
    ({ status }) => status === 'scheduled',
  );
  const contactIds = [
    ...new Set([
      ...allTaskRows.flatMap((task) =>
        task.contact_id ? [task.contact_id] : [],
      ),
      ...visits.flatMap(({ contact }) => (contact ? [contact.id] : [])),
    ]),
  ];
  const cadenceRunIds = [
    ...new Set(
      allTaskRows.flatMap((task) =>
        task.origin === 'cadence' && task.cadence_run_id
          ? [task.cadence_run_id]
          : [],
      ),
    ),
  ];
  const [contactResult, cadenceRunResult, variantResult] = await Promise.all([
    contactIds.length > 0
      ? supabase
          .from('contacts')
          .select(
            'id, name, phone_e164, model_interest_id, stage_id, stage_entered_at, lost_at, assignee_kind, assignee_user_id, opt_out',
          )
          .in('id', contactIds)
      : Promise.resolve({ data: [], error: null }),
    cadenceRunIds.length > 0
      ? supabase
          .from('cadence_runs')
          .select('id, total_steps')
          .in('id', cadenceRunIds)
      : Promise.resolve({ data: [], error: null }),
    allTaskRows.some(({ variant_id }) => variant_id)
      ? supabase
          .from('product_variants')
          .select('id, product_id, color')
          .in(
            'id',
            allTaskRows.flatMap((task) =>
              task.variant_id ? [task.variant_id] : [],
            ),
          )
      : Promise.resolve({ data: [], error: null }),
  ]);
  const { data: contactRows, error: contactsError } = contactResult;
  if (contactsError) throw contactsError;
  if (cadenceRunResult.error) throw cadenceRunResult.error;
  if (variantResult.error) throw variantResult.error;

  const contacts = new Map(
    ((contactRows ?? []) as ContactRow[]).map((contact) => [
      contact.id,
      contact,
    ]),
  );
  const cadenceTotalSteps = new Map(
    (cadenceRunResult.data ?? []).map(({ id, total_steps }) => [
      id,
      total_steps,
    ]),
  );
  const profileNames = new Map(
    ((profileRows ?? []) as ProfileRow[]).map((profile) => [
      profile.id,
      profile.full_name,
    ]),
  );
  const modelIds = [
    ...new Set(
      Array.from(contacts.values()).flatMap(({ model_interest_id }) =>
        model_interest_id ? [model_interest_id] : [],
      ),
    ),
  ];
  const variantsById = new Map(
    (variantResult.data ?? []).map(({ id, product_id, color }) => [
      id,
      { productId: product_id, color },
    ]),
  );
  const productIdsForVariants = [
    ...new Set(
      Array.from(variantsById.values()).map(({ productId }) => productId),
    ),
  ];
  const stageIds = [
    ...new Set(
      Array.from(contacts.values()).flatMap(({ stage_id }) =>
        stage_id ? [stage_id] : [],
      ),
    ),
  ];
  const [productResult, stageResult, conversationResult, nextVisitResult] =
    await Promise.all([
      modelIds.length > 0 || productIdsForVariants.length > 0
        ? supabase
            .from('products')
            .select('id, brand, model, version')
            .in('id', [...new Set([...modelIds, ...productIdsForVariants])])
        : Promise.resolve({ data: [], error: null }),
      stageIds.length > 0
        ? supabase.from('pipeline_stages').select('id, name').in('id', stageIds)
        : Promise.resolve({ data: [], error: null }),
      contactIds.length > 0
        ? supabase
            .from('conversations')
            .select('id, contact_id, created_at, inbox')
            .in('contact_id', contactIds)
            .order('created_at', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      contactIds.length > 0
        ? supabase
            .from('visits')
            .select('contact_id, starts_at')
            .in('contact_id', contactIds)
            .eq('status', 'scheduled')
            .gt('starts_at', now.toISOString())
            .order('starts_at')
        : Promise.resolve({ data: [], error: null }),
    ]);
  if (productResult.error) throw productResult.error;
  if (stageResult.error) throw stageResult.error;
  if (conversationResult.error) throw conversationResult.error;
  if (nextVisitResult.error) throw nextVisitResult.error;

  const productNames = new Map(
    (productResult.data ?? []).map(({ id, brand, model, version }) => [
      id,
      [brand, model, version].filter(Boolean).join(' '),
    ]),
  );
  const productLabels = new Map(
    (productResult.data ?? []).map(({ id, model, version }) => [
      id,
      [model, version].filter(Boolean).join(' '),
    ]),
  );
  const productsById = new Map(
    (productResult.data ?? []).map(({ id, model, version }) => [
      id,
      { model, version },
    ]),
  );
  const variants = new Map(
    Array.from(variantsById.entries()).flatMap(([id, { productId, color }]) => {
      const product = productsById.get(productId);
      return product
        ? [[id, { model: product.model, version: product.version, color }]]
        : [];
    }),
  );
  const stageNames = new Map(
    (stageResult.data ?? []).map(({ id, name }) => [id, name]),
  );
  const conversationIds = new Map<string, string>();
  const conversationsByContact = new Map<
    string,
    { id: string; inbox: 'sales' | 'other' }[]
  >();
  for (const conversation of conversationResult.data ?? []) {
    const conversations =
      conversationsByContact.get(conversation.contact_id) ?? [];
    conversations.push({ id: conversation.id, inbox: conversation.inbox });
    conversationsByContact.set(conversation.contact_id, conversations);
  }
  for (const [contactId, conversations] of conversationsByContact) {
    const conversationId = preferredTaskConversationId(conversations);
    if (conversationId) conversationIds.set(contactId, conversationId);
  }
  const nextVisitTimes = indexNextScheduledVisitTimes(
    nextVisitResult.data ?? [],
    now,
  );
  const taskItems = allTaskRows.map((task) =>
    mapTask(
      task,
      cadenceTotalSteps,
      contacts,
      productNames,
      productLabels,
      stageNames,
      profileNames,
      conversationIds,
      nextVisitTimes,
      variants,
    ),
  );
  const taskById = new Map(taskItems.map((task) => [task.id, task]));

  return {
    tasks: tasks.map((task) => taskById.get(task.id)!),
    selectedTask: selectedTaskRow
      ? (taskById.get(selectedTaskRow.id) ?? null)
      : null,
    visits,
    visitDialogData,
    profiles: ((profileRows ?? []) as ProfileRow[])
      .filter(({ active, role_key }) => active && role_key !== null)
      .map(({ id, full_name }) => ({ id, fullName: full_name })),
    canReassign,
    canViewAll,
    currentUserId,
    currentUserName,
    scope,
    lostReason: lostReasonRow,
    autoLostDays: settingsRow?.auto_lost_days ?? 7,
    storeName: storeSettingsRow?.store_name ?? null,
  };
}

export async function loadContactTasks(
  supabase: SupabaseClient<Database>,
  contactId: string,
): Promise<ContactTaskSummary> {
  const { data, error } = await supabase
    .from('tasks')
    .select('id, title, type, origin, due_at, priority, status, completed_at')
    .eq('contact_id', contactId)
    .neq('status', 'cancelled')
    .order('due_at', { ascending: true });
  if (error) throw error;

  const tasks = data ?? [];
  return {
    open: tasks.filter(({ status }) => status === 'open'),
    done: tasks
      .filter(({ status }) => status === 'done')
      .sort((first, second) =>
        (second.completed_at ?? '').localeCompare(first.completed_at ?? ''),
      )
      .slice(0, 3),
  };
}
