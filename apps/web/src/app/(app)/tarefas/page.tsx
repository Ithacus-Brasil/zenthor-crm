import { TasksClient } from '@/components/tasks/tasks-client';
import { requireAccess } from '@/lib/auth/require-access';
import { loadTaskPageData } from '@/lib/tasks/page-data';
import { createClient } from '@/lib/supabase/server';

type TasksSearchParams = {
  escopo?: string | string[];
  tarefa?: string | string[];
};

export const dynamic = 'force-dynamic';

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<TasksSearchParams>;
}) {
  const [params, user, supabase] = await Promise.all([
    searchParams,
    requireAccess('/tarefas'),
    createClient(),
  ]);
  const data = await loadTaskPageData(supabase, {
    currentUserId: user.id,
    currentUserName: user.fullName,
    canReassign: user.permissions.includes('contacts.reassign'),
    canViewAll: user.permissions.includes('contacts.view_all'),
    requestedScope: Array.isArray(params.escopo)
      ? params.escopo[0]
      : params.escopo,
    selectedTaskId: Array.isArray(params.tarefa)
      ? params.tarefa[0]
      : params.tarefa,
  });

  return <TasksClient data={data} />;
}
