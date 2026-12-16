import { ContactCreatePageForm } from '@/components/contacts/contact-create-page-form';
import { createContactAction } from '@/app/(app)/contatos/actions';
import { getCurrentUser } from '@/lib/auth/current-user';
import { selectNewContactStage } from '@/lib/contacts/new-stage';
import { createClient } from '@/lib/supabase/server';

type NewContactPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function NewContactPage({
  searchParams,
}: NewContactPageProps) {
  const [rawParams, user] = await Promise.all([searchParams, getCurrentUser()]);
  const supabase = await createClient();
  const [
    productsResult,
    stagesResult,
    detailsResult,
    profilesResult,
    tagsResult,
  ] = await Promise.all([
    supabase
      .from('products')
      .select('id, brand, model, version')
      .eq('active', true)
      .order('brand')
      .order('model'),
    supabase
      .from('pipeline_stages')
      .select('id, name, system_kind, phase, position')
      .eq('active', true)
      .order('phase')
      .order('position'),
    supabase
      .from('source_details')
      .select('id, source_type, label')
      .eq('active', true)
      .order('label'),
    user.permissions.includes('contacts.reassign')
      ? supabase
          .from('profiles')
          .select('id, full_name')
          .eq('active', true)
          .order('full_name')
      : Promise.resolve({ data: [], error: null }),
    supabase.from('tags').select('id, name, color').order('name'),
  ]);

  const loadError = [
    productsResult.error,
    stagesResult.error,
    detailsResult.error,
    profilesResult.error,
    tagsResult.error,
  ].some(Boolean);
  const defaultStage = selectNewContactStage(
    stagesResult.data ?? [],
    rawParams.etapa,
  );

  return (
    <ContactCreatePageForm
      action={createContactAction}
      canReassign={user.permissions.includes('contacts.reassign')}
      initial={{ stage_id: defaultStage?.id ?? null }}
      loadError={loadError}
      products={productsResult.data ?? []}
      profiles={profilesResult.data ?? []}
      sourceDetails={detailsResult.data ?? []}
      stages={stagesResult.data ?? []}
      tags={tagsResult.data ?? []}
    />
  );
}
