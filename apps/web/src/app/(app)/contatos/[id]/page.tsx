import Link from 'next/link';
import { formatDateTimeBR, formatPhoneBR } from '@zenthor/core';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  ContactAssigneeControl,
  ContactNoteForm,
  ContactStageForm,
  ContactTagEditor,
} from '@/components/contacts/contact-controls';
import { ContactForm } from '@/components/contacts/contact-form';
import { updateContactAction } from '@/app/(app)/contatos/actions';
import { notFound } from 'next/navigation';
import { actorLabel, describeActivity } from '@/lib/contacts/activities';
import { contactRecordIdSchema } from '@/lib/contacts/schemas';
import { getCurrentUser } from '@/lib/auth/current-user';
import { createClient } from '@/lib/supabase/server';
import { ptBR } from '@/lib/i18n/pt-BR';

type ContactPageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aviso?: string | string[] }>;
};

export default async function ContactPage({
  params,
  searchParams,
}: ContactPageProps) {
  const [{ id }, { aviso }, user] = await Promise.all([
    params,
    searchParams,
    getCurrentUser(),
  ]);
  const parsedId = contactRecordIdSchema.safeParse(id);

  if (!parsedId.success) {
    notFound();
  }

  const supabase = await createClient();
  const { data: contact } = await supabase
    .from('contacts')
    .select('*')
    .eq('id', parsedId.data)
    .maybeSingle();

  if (!contact) {
    notFound();
  }

  const [
    activitiesResult,
    profilesResult,
    stagesResult,
    productsResult,
    variantsResult,
    sourceDetailsResult,
    tagsResult,
    contactTagsResult,
  ] = await Promise.all([
    supabase
      .from('activities')
      .select('id, type, payload, actor_kind, actor_id, created_at')
      .eq('contact_id', contact.id)
      .order('created_at', { ascending: false })
      .limit(100),
    supabase
      .from('profiles')
      .select('id, full_name, active')
      .order('full_name'),
    supabase
      .from('pipeline_stages')
      .select('id, name, phase, position, active')
      .order('phase')
      .order('position'),
    supabase
      .from('products')
      .select('id, brand, model, version, active')
      .order('brand')
      .order('model'),
    supabase.from('product_variants').select('id, color'),
    supabase
      .from('source_details')
      .select('id, source_type, label, active')
      .order('label'),
    supabase.from('tags').select('id, name, color').order('name'),
    supabase.from('contact_tags').select('tag_id').eq('contact_id', contact.id),
  ]);

  const profiles = profilesResult.data ?? [];
  const stages = stagesResult.data ?? [];
  const products = productsResult.data ?? [];
  const variants = variantsResult.data ?? [];
  const sourceDetails = sourceDetailsResult.data ?? [];
  const allTags = tagsResult.data ?? [];
  const tagsById = new Map(allTags.map((tag) => [tag.id, tag]));
  const currentTags = (contactTagsResult.data ?? []).flatMap(({ tag_id }) => {
    const tag = tagsById.get(tag_id);
    return tag ? [tag] : [];
  });
  const currentTagIds = new Set(currentTags.map((tag) => tag.id));
  const activeProducts = products.filter(
    (product) => product.active || product.id === contact.model_interest_id,
  );
  const activeDetails = sourceDetails.filter(
    (detail) => detail.active || detail.id === contact.source_detail_id,
  );
  const activeStages = stages.filter(
    (stage) => stage.active || stage.id === contact.stage_id,
  );
  const activeProfiles = profiles.filter(
    (profile) => profile.active || profile.id === contact.assignee_user_id,
  );
  const activityLookups = {
    profiles: Object.fromEntries(
      profiles.map((profile) => [profile.id, profile.full_name]),
    ),
    stages: Object.fromEntries(stages.map((stage) => [stage.id, stage.name])),
    products: Object.fromEntries(
      products.map((product) => [
        product.id,
        [product.brand, product.model, product.version]
          .filter(Boolean)
          .join(' '),
      ]),
    ),
    variants: Object.fromEntries(
      variants.map((variant) => [variant.id, variant.color]),
    ),
    sourceDetails: Object.fromEntries(
      sourceDetails.map((detail) => [detail.id, detail.label]),
    ),
  };
  const profileNames = new Map(
    profiles.map((profile) => [profile.id, profile.full_name] as const),
  );
  const assigneeLabel =
    contact.assignee_kind === 'ai'
      ? ptBR.contacts.activity.ai
      : contact.assignee_kind === 'none'
        ? ptBR.contacts.activity.noAssignee
        : contact.assignee_user_id
          ? (profileNames.get(contact.assignee_user_id) ??
            ptBR.contacts.unknown)
          : ptBR.contacts.unknown;
  const loadError = [
    activitiesResult.error,
    profilesResult.error,
    stagesResult.error,
    productsResult.error,
    variantsResult.error,
    sourceDetailsResult.error,
    tagsResult.error,
    contactTagsResult.error,
  ].some(Boolean);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <Button asChild variant="link">
        <Link href="/contatos">{ptBR.contacts.fields.backToContacts}</Link>
      </Button>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold text-neutral-950">
            {contact.name ??
              (contact.phone_e164
                ? formatPhoneBR(contact.phone_e164)
                : ptBR.contacts.unknown)}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            {contact.phone_e164 ? (
              <span className="text-sm text-neutral-600">
                {formatPhoneBR(contact.phone_e164)}
              </span>
            ) : null}
            <Badge
              variant={contact.status === 'customer' ? 'default' : 'secondary'}
            >
              {ptBR.contacts.activity.status[contact.status]}
            </Badge>
            {contact.opt_out ? (
              <Badge variant="outline">{ptBR.contacts.optOutBadge}</Badge>
            ) : null}
            <Badge variant="outline">{assigneeLabel}</Badge>
          </div>
        </div>
      </header>

      {aviso === 'etiquetas' ? (
        <Card
          className="border-amber-300 p-4 text-sm text-amber-950"
          role="status"
        >
          {ptBR.contacts.notices.tagsNotAdded}
        </Card>
      ) : null}

      {loadError ? (
        <Card className="border-red-200 p-4 text-sm text-red-700">
          {ptBR.contacts.errors.loadHistory}
        </Card>
      ) : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(20rem,0.9fr)]">
        <div className="space-y-5">
          <ContactForm
            action={updateContactAction.bind(null, contact.id)}
            editing
            initial={contact}
            products={activeProducts}
            profiles={activeProfiles}
            sourceDetails={activeDetails}
            stages={activeStages}
            submitLabel={ptBR.contacts.fields.saveChanges}
          />

          <Card>
            <CardHeader>
              <CardTitle>{ptBR.contacts.fields.stage}</CardTitle>
            </CardHeader>
            <CardContent>
              <ContactStageForm
                contactId={contact.id}
                stageId={contact.stage_id}
                stages={activeStages}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{ptBR.contacts.fields.assignee}</CardTitle>
            </CardHeader>
            <CardContent>
              <ContactAssigneeControl
                assigneeLabel={assigneeLabel}
                assigneeUserId={contact.assignee_user_id}
                canClaim={
                  user.roleKey === 'seller' && contact.assignee_user_id === null
                }
                canReassign={user.permissions.includes('contacts.reassign')}
                contactId={contact.id}
                profiles={activeProfiles}
              />
            </CardContent>
          </Card>

          <ContactTagEditor
            availableTags={allTags.filter((tag) => !currentTagIds.has(tag.id))}
            contactId={contact.id}
            currentTags={currentTags}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle>{ptBR.contacts.fields.history}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <ContactNoteForm contactId={contact.id} />
            {(activitiesResult.data ?? []).length === 0 ? (
              <p className="text-sm text-neutral-600">
                {ptBR.contacts.noHistory}
              </p>
            ) : (
              <ol className="space-y-4">
                {(activitiesResult.data ?? []).map((activity) => {
                  const description = describeActivity(
                    activity,
                    activityLookups,
                  );

                  return (
                    <li
                      className="border-l-2 border-neutral-200 pl-4"
                      key={activity.id}
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                        <h3 className="font-medium text-neutral-950">
                          {description.title}
                        </h3>
                        <time
                          className="text-xs text-neutral-500"
                          dateTime={activity.created_at}
                        >
                          {formatDateTimeBR(activity.created_at)}
                        </time>
                      </div>
                      {description.detail ? (
                        <p className="mt-1 whitespace-pre-wrap text-sm text-neutral-700">
                          {description.detail}
                        </p>
                      ) : null}
                      <p className="mt-1 text-xs text-neutral-500">
                        {ptBR.contacts.fields.actor}:{' '}
                        {actorLabel(activity, activityLookups)}
                      </p>
                    </li>
                  );
                })}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
