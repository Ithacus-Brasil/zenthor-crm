import type { Database } from '@zenthor/db';
import { ContactRecord } from '@/components/contacts/contact-record';
import { PaymentMethodsProvider } from '@/components/pipeline/payment-methods-provider';
import { FlashToast } from '@/components/app/flash-toast';
import { updateContactAction } from '@/app/(app)/contatos/actions';
import { notFound } from 'next/navigation';
import { contactRecordIdSchema } from '@/lib/contacts/schemas';
import { getCurrentUser } from '@/lib/auth/current-user';
import { canClaimContact } from '@/lib/contacts/can-claim';
import { ptBR } from '@/lib/i18n/pt-BR';
import { createClient } from '@/lib/supabase/server';
import {
  loadNextScheduledVisit,
  loadVisitDialogData,
} from '@/lib/agenda/page-data';
import { loadContactTasks } from '@/lib/tasks/page-data';
import { chunk } from '@/lib/utils';
import type { ActivityLookups } from '@/lib/contacts/activities';
import type { PipelineProductOption } from '@/lib/pipeline/page-data';
import type { ContactFormProduct } from '@/components/contacts/contact-form';
import type { VisitDialogData } from '@/lib/agenda/page-data';

type ContactPageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aviso?: string | string[] }>;
};

type ProductRow = Database['public']['Tables']['products']['Row'];
type SaleRow = Database['public']['Tables']['sales']['Row'];
type ContactRow = Database['public']['Tables']['contacts']['Row'];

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
  const { data: contactMarker } = await supabase
    .from('contacts')
    .select('id, anonymized_at')
    .eq('id', parsedId.data)
    .maybeSingle();

  if (!contactMarker) {
    notFound();
  }

  if (contactMarker.anonymized_at) {
    const contact = {
      id: contactMarker.id,
      anonymized_at: contactMarker.anonymized_at,
    } as ContactRow;

    return (
      <>
        <FlashToast messages={{ criado: ptBR.contacts.created }} />
        <ContactRecord
          activities={[]}
          activityLookups={{}}
          availableTags={[]}
          canClaim={false}
          canAnonymize={false}
          canDelete={false}
          canReassign={false}
          contact={contact}
          currentLostReason={null}
          currentLostVariant={null}
          currentTags={[]}
          formProducts={[]}
          loadError={false}
          lostReasons={[]}
          products={[]}
          profiles={[]}
          sales={[]}
          salesConversationId={null}
          visitDialogData={{} as VisitDialogData}
          nextVisit={null}
          contactTasks={{ open: [], done: [] }}
          showTagsNotice={false}
          sourceDetails={[]}
          stages={[]}
          updateAction={updateContactAction.bind(null, contact.id)}
        />
      </>
    );
  }

  const { data: contact } = await supabase
    .from('contacts')
    .select('*')
    .eq('id', contactMarker.id)
    .maybeSingle();

  if (!contact) {
    notFound();
  }

  const [visitDialogData, nextVisit, contactTasks] = await Promise.all([
    loadVisitDialogData(supabase, user.id, user.permissions),
    loadNextScheduledVisit(supabase, contact.id),
    loadContactTasks(supabase, contact.id),
  ]);

  const [
    activitiesResult,
    profilesResult,
    stagesResult,
    productsResult,
    variantsResult,
    sourceDetailsResult,
    tagsResult,
    contactTagsResult,
    lostReasonsResult,
    salesResult,
    paymentMethodsResult,
    salesConversationResult,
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
      .select('id, name, phase, position, active, system_kind')
      .order('phase')
      .order('position'),
    supabase
      .from('products')
      .select('id, brand, model, version, price, active')
      .order('brand')
      .order('model'),
    supabase.from('product_variants').select('id, product_id, color, quantity'),
    supabase
      .from('source_details')
      .select('id, source_type, label, active')
      .order('label'),
    supabase.from('tags').select('id, name, color').order('name'),
    supabase.from('contact_tags').select('tag_id').eq('contact_id', contact.id),
    supabase
      .from('lost_reasons')
      .select('id, label, system_kind, recovery_delay_days, position, active')
      .order('position'),
    supabase
      .from('sales')
      .select(
        'id, product_id, variant_id, value, payment_method, down_payment, installments, delivery_type, delivery_date, note, sold_at, reverted_at',
      )
      .eq('contact_id', contact.id)
      .order('sold_at', { ascending: false }),
    supabase
      .from('payment_methods')
      .select('key, label, enabled, requires_down_payment, allows_installments')
      .order('position'),
    supabase
      .from('conversations')
      .select('id, created_at')
      .eq('contact_id', contact.id)
      .eq('inbox', 'sales')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const activityVisitIds = [
    ...new Set(
      (activitiesResult.data ?? []).flatMap(({ payload }) => {
        if (
          typeof payload !== 'object' ||
          payload === null ||
          Array.isArray(payload)
        ) {
          return [];
        }
        return typeof payload.visit_id === 'string' ? [payload.visit_id] : [];
      }),
    ),
  ];
  const activityVisitResults = await Promise.all(
    chunk(activityVisitIds, 100).map((ids) =>
      supabase.from('visits').select('id, starts_at').in('id', ids),
    ),
  );
  const activityVisitsResult = {
    data: activityVisitResults.flatMap(({ data }) => data ?? []),
    error: activityVisitResults.find(({ error }) => error)?.error ?? null,
  };

  const profiles = profilesResult.data ?? [];
  const allStages = stagesResult.data ?? [];
  const allProducts = (productsResult.data ?? []) as Pick<
    ProductRow,
    'id' | 'brand' | 'model' | 'version' | 'price' | 'active'
  >[];
  const variants = variantsResult.data ?? [];
  const sourceDetails = sourceDetailsResult.data ?? [];
  const lostReasons = lostReasonsResult.data ?? [];
  const sales = (salesResult.data ?? []) as Pick<
    SaleRow,
    | 'id'
    | 'product_id'
    | 'variant_id'
    | 'value'
    | 'payment_method'
    | 'down_payment'
    | 'installments'
    | 'delivery_type'
    | 'delivery_date'
    | 'note'
    | 'sold_at'
    | 'reverted_at'
  >[];
  const allTags = tagsResult.data ?? [];
  const tagsById = new Map(allTags.map((tag) => [tag.id, tag]));
  const currentTags = (contactTagsResult.data ?? []).flatMap(({ tag_id }) => {
    const tag = tagsById.get(tag_id);
    return tag ? [tag] : [];
  });
  const currentTagIds = new Set(currentTags.map((tag) => tag.id));
  const productsById = new Map(
    allProducts.map((product) => [product.id, product]),
  );
  const variantsById = new Map(
    variants.map((variant) => [variant.id, variant] as const),
  );
  const variantsByProduct = new Map<
    string,
    PipelineProductOption['variants']
  >();
  for (const variant of variants) {
    const productVariants = variantsByProduct.get(variant.product_id) ?? [];
    productVariants.push({
      id: variant.id,
      color: variant.color,
      quantity: variant.quantity,
    });
    variantsByProduct.set(variant.product_id, productVariants);
  }
  const products: PipelineProductOption[] = allProducts
    .filter(({ active }) => active)
    .map((product) => ({
      id: product.id,
      brand: product.brand,
      model: product.model,
      version: product.version,
      price: product.price,
      variants: variantsByProduct.get(product.id) ?? [],
    }));
  const formProducts: ContactFormProduct[] = allProducts
    .filter(
      (product) => product.active || product.id === contact.model_interest_id,
    )
    .map(({ id, brand, model, version }) => ({
      id,
      brand,
      model,
      version,
    }));
  const activeDetails = sourceDetails.filter(
    (detail) => detail.active || detail.id === contact.source_detail_id,
  );
  const activeStages = allStages.filter(
    (stage) =>
      stage.active ||
      stage.id === contact.stage_id ||
      stage.system_kind === 'won',
  );
  const activeProfiles = profiles.filter(
    (profile) => profile.active || profile.id === contact.assignee_user_id,
  );
  const productLabels = Object.fromEntries(
    allProducts.map((product) => [
      product.id,
      [product.brand, product.model, product.version].filter(Boolean).join(' '),
    ]),
  );
  const activitySales = Object.fromEntries(
    sales.map((sale) => {
      const product = productsById.get(sale.product_id);
      const variant = variantsById.get(sale.variant_id);
      return [
        sale.id,
        {
          productLabel: product
            ? [product.brand, product.model, product.version]
                .filter(Boolean)
                .join(' ')
            : null,
          variantColor: variant?.color ?? null,
          value: Number(sale.value),
          paymentMethod: sale.payment_method,
          installments:
            sale.installments === null ? null : Number(sale.installments),
          deliveryDate: sale.delivery_date,
        },
      ];
    }),
  );
  const paymentMethods = (paymentMethodsResult.data ?? [])
    .filter(({ enabled }) => enabled)
    .map(({ key, label, requires_down_payment, allows_installments }) => ({
      key,
      label,
      requires_down_payment,
      allows_installments,
    }));
  const activityLookups: ActivityLookups = {
    profiles: Object.fromEntries(
      profiles.map((profile) => [profile.id, profile.full_name]),
    ),
    stages: Object.fromEntries(
      allStages.map((stage) => [stage.id, stage.name]),
    ),
    products: productLabels,
    visits: Object.fromEntries(
      (activityVisitsResult.data ?? []).map((visit) => [
        visit.id,
        { startsAt: visit.starts_at },
      ]),
    ),
    variants: Object.fromEntries(
      variants.map((variant) => [variant.id, variant.color]),
    ),
    sourceDetails: Object.fromEntries(
      sourceDetails.map((detail) => [detail.id, detail.label]),
    ),
    lostReasons: Object.fromEntries(
      lostReasons.map((reason) => [
        reason.id,
        { label: reason.label, systemKind: reason.system_kind },
      ]),
    ),
    paymentMethods: Object.fromEntries(
      (paymentMethodsResult.data ?? []).map(({ key, label }) => [key, label]),
    ),
    sales: activitySales,
  };
  const loadError = [
    activitiesResult.error,
    activityVisitsResult.error,
    profilesResult.error,
    stagesResult.error,
    productsResult.error,
    variantsResult.error,
    sourceDetailsResult.error,
    tagsResult.error,
    contactTagsResult.error,
    lostReasonsResult.error,
    salesResult.error,
    paymentMethodsResult.error,
    salesConversationResult.error,
  ].some(Boolean);
  const contactSales = sales.map((sale) => {
    const product = productsById.get(sale.product_id);
    return {
      ...sale,
      productLabel: product
        ? [product.brand, product.model, product.version]
            .filter(Boolean)
            .join(' ')
        : null,
      variantColor: variantsById.get(sale.variant_id)?.color ?? null,
    };
  });
  const currentLostReason =
    lostReasons.find(
      ({ id: reasonId }) => reasonId === contact.lost_reason_id,
    ) ?? null;
  const currentLostVariant = contact.lost_variant_id
    ? variantsById.get(contact.lost_variant_id)
    : null;
  const currentLostProduct = currentLostVariant
    ? productsById.get(currentLostVariant.product_id)
    : null;

  return (
    <PaymentMethodsProvider methods={paymentMethods}>
      <>
        <FlashToast messages={{ criado: ptBR.contacts.created }} />
        <ContactRecord
          activities={activitiesResult.data ?? []}
          activityLookups={activityLookups}
          availableTags={allTags.filter((tag) => !currentTagIds.has(tag.id))}
          canClaim={canClaimContact(user.permissions, contact)}
          canAnonymize={user.permissions.includes('contacts.anonymize')}
          canDelete={user.permissions.includes('contacts.delete')}
          canReassign={user.permissions.includes('contacts.reassign')}
          canScheduleUnassigned={user.permissions.includes('contacts.claim')}
          contact={contact}
          currentLostReason={
            currentLostReason
              ? {
                  label: currentLostReason.label,
                  system_kind: currentLostReason.system_kind,
                }
              : null
          }
          currentLostVariant={
            currentLostVariant && currentLostProduct
              ? {
                  productLabel: [
                    currentLostProduct.brand,
                    currentLostProduct.model,
                    currentLostProduct.version,
                  ]
                    .filter(Boolean)
                    .join(' '),
                  color: currentLostVariant.color,
                }
              : null
          }
          currentTags={currentTags}
          formProducts={formProducts}
          loadError={loadError}
          lostReasons={lostReasons
            .filter((reason) => reason.active)
            .map((reason) => ({
              id: reason.id,
              label: reason.label,
              system_kind: reason.system_kind,
              recovery_delay_days: reason.recovery_delay_days,
              position: reason.position,
            }))}
          products={products}
          profiles={activeProfiles}
          sales={contactSales}
          salesConversationId={salesConversationResult.data?.id ?? null}
          visitDialogData={visitDialogData}
          nextVisit={nextVisit}
          contactTasks={contactTasks}
          showTagsNotice={aviso === 'etiquetas'}
          sourceDetails={activeDetails}
          stages={activeStages}
          updateAction={updateContactAction.bind(null, contact.id)}
        />
      </>
    </PaymentMethodsProvider>
  );
}
