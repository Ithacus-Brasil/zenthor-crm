import { notFound } from 'next/navigation';
import { QuickRepliesManager } from '@/components/settings/quick-replies-manager';
import { requireAccess } from '@/lib/auth/require-access';
import { ptBR } from '@/lib/i18n/pt-BR';
import { canAccessSettingsTab } from '@/lib/settings/navigation';
import { createClient } from '@/lib/supabase/server';

export default async function QuickRepliesPage() {
  const user = await requireAccess('/ajustes');

  if (!canAccessSettingsTab('/ajustes/respostas-rapidas', user.permissions)) {
    notFound();
  }

  const supabase = await createClient();
  const [repliesResult, storeSettings] = await Promise.all([
    supabase
      .from('quick_replies')
      .select('id, shortcut, title, body, kind, active, position')
      .eq('kind', 'quick_reply')
      .order('position')
      .order('title'),
    supabase
      .from('store_settings')
      .select('store_name')
      .eq('id', 1)
      .maybeSingle(),
  ]);

  return (
    <div className="w-full space-y-6">
      {repliesResult.error ? (
        <p
          aria-live="polite"
          className="rounded-control border border-alerta/20 bg-alerta/8 p-3 text-size-label text-alerta"
        >
          {ptBR.settings.quickReplies.loadError}
        </p>
      ) : null}
      <QuickRepliesManager
        replies={repliesResult.data ?? []}
        storeName={storeSettings.data?.store_name ?? null}
      />
    </div>
  );
}
