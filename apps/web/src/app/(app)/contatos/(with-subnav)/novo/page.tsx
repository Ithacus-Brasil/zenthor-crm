import Link from 'next/link';
import { ContactForm } from '@/components/contacts/contact-form';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { createContactAction } from '@/app/(app)/contatos/actions';
import { getCurrentUser } from '@/lib/auth/current-user';
import { selectNewContactStage } from '@/lib/contacts/new-stage';
import { createClient } from '@/lib/supabase/server';
import { ptBR } from '@/lib/i18n/pt-BR';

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
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="space-y-3">
        <Button asChild variant="link">
          <Link href="/contatos">{ptBR.contacts.fields.cancel}</Link>
        </Button>
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold text-marinho">
            {ptBR.contacts.newContact}
          </h1>
          <p className="text-texto2">{ptBR.contacts.createDescription}</p>
        </div>
      </header>

      {loadError ? (
        <Card className="border-alerta/20 p-4 text-sm text-alerta bg-alerta/8">
          {ptBR.contacts.errors.loadOptions}
        </Card>
      ) : null}

      <ContactForm
        action={createContactAction}
        canReassign={user.permissions.includes('contacts.reassign')}
        initial={{ stage_id: defaultStage?.id ?? null }}
        products={productsResult.data ?? []}
        profiles={profilesResult.data ?? []}
        showTags
        showWorkflowFields
        sourceDetails={detailsResult.data ?? []}
        stages={stagesResult.data ?? []}
        tags={tagsResult.data ?? []}
      />
    </div>
  );
}
