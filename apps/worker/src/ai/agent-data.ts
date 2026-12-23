import {
  AGENT_SETTINGS_COLUMNS,
  buildPhotoCounts,
  offerableInventory,
  toCatalogStatus,
  toPreviousTurn,
  toAgentConfig,
  toInventoryItems,
} from '@zenthor/ai';
import type {
  AgentConfig,
  AgentConfigRows,
  ContactSnapshot,
  HistoryMessage,
  ProductRow,
  ProductVariantRow,
  ProductPhotoRow,
  PreviousTurn,
} from '@zenthor/ai';
import type { Pool } from 'pg';
import type { WorkerConfig } from '../config.js';

export type AgentInputs = {
  config: AgentConfig;
  inventory: ReturnType<typeof toInventoryItems>;
  photoCounts: Map<string, number>;
};

export type ConversationInputs = {
  channelId: string;
  contactId: string;
  contact: ContactSnapshot;
  history: (HistoryMessage & { messageId: string })[];
  previousTurns: PreviousTurn[];
};

type HistoryRow = {
  id: string;
  seq: number;
  direction: 'in' | 'out';
  sender_kind: HistoryMessage['senderKind'];
  type: string;
  body: string | null;
  caption: string | null;
  transcript: string | null;
  created_at: Date | string;
  media_path: string | null;
  media_mime: string | null;
  media_size: number | string | null;
  media_status: string;
};

type ContactRow = {
  channel_id: string;
  contact_id: string;
  status: ContactSnapshot['status'];
  name: string | null;
  name_from_whatsapp: boolean;
  city: string | null;
  model_interest_id: string | null;
  in_goiania: boolean | null;
  purchase_type: ContactSnapshot['purchaseType'];
  payment_interest: ContactSnapshot['paymentInterest'];
  color_interest: string | null;
  usage: ContactSnapshot['usage'];
  daily_distance_km: number | null;
};

type PreviousTurnRow = {
  created_at: Date | string;
  superseded: boolean | null;
  output: unknown;
  tool_calls: unknown;
};

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export async function loadAgentInputs(
  pool: Pool,
  now = new Date(),
): Promise<AgentInputs> {
  const [
    settingsResult,
    paymentMethodsResult,
    faqsResult,
    storeResult,
    hoursResult,
    holidaysResult,
    sellerNamesResult,
    sellerNotesResult,
    productsResult,
    variantsResult,
    photosResult,
  ] = await Promise.all([
    pool.query<AgentConfigRows['settings']>(
      `select ${AGENT_SETTINGS_COLUMNS}
       from public.ai_settings
       where id = 1`,
    ),
    pool.query<AgentConfigRows['paymentMethods'][number]>(
      `select key, label, requires_down_payment, allows_installments
       from public.payment_methods
       where enabled
       order by position`,
    ),
    pool.query<AgentConfigRows['faqs'][number]>(
      'select * from public.ai_faqs order by position',
    ),
    pool.query<AgentConfigRows['store']>(
      'select * from public.store_settings where id = 1',
    ),
    pool.query<AgentConfigRows['openingHours'][number]>(
      'select * from public.opening_hours order by weekday',
    ),
    pool.query<AgentConfigRows['holidays'][number]>(
      `select id, date::text as date, label, created_at
       from public.holidays
       order by date`,
    ),
    pool.query<{ full_name: string }>(
      `select full_name
       from public.profiles
       where active
       order by full_name`,
    ),
    pool.query<{ product_id: string; notes: string }>(
      `select product_id, notes
       from public.product_seller_notes
       order by product_id`,
    ),
    pool.query<ProductRow>(
      `select * from public.products
       order by position, brand, model, version`,
    ),
    pool.query<ProductVariantRow>(
      `select variant.*
       from public.product_variants as variant
       join public.products as product on product.id = variant.product_id
       order by variant.color`,
    ),
    pool.query<ProductPhotoRow>(
      `select product_id, variant_id, count(*)::integer as count
       from public.product_media
       where kind = 'image'
       group by product_id, variant_id`,
    ),
  ]);

  const settings = settingsResult.rows[0];
  const store = storeResult.rows[0];
  if (!settings || !store) {
    throw new Error('AI settings or store settings are missing.');
  }

  const products = productsResult.rows.map((product) => ({
    ...product,
    price: product.price === null ? null : Number(product.price),
    charge_cost_brl:
      product.charge_cost_brl === null ? null : Number(product.charge_cost_brl),
  }));
  const rows: AgentConfigRows = {
    settings,
    paymentMethods: paymentMethodsResult.rows,
    faqs: faqsResult.rows,
    store,
    openingHours: hoursResult.rows,
    holidays: holidaysResult.rows,
    sellerFirstNames: sellerNamesResult.rows.map(({ full_name }) => full_name),
    sellerNotes: sellerNotesResult.rows,
    catalog: toCatalogStatus(products, variantsResult.rows),
  };

  return {
    config: toAgentConfig(rows, now),
    inventory: toInventoryItems(
      products.filter((product) => product.active),
      variantsResult.rows,
    ),
    photoCounts: buildPhotoCounts(photosResult.rows),
  };
}

export async function loadConversationInputs(
  pool: Pool,
  conversationId: string,
  inventory: AgentInputs['inventory'],
  config: Pick<WorkerConfig, 'SUPABASE_URL' | 'SUPABASE_SERVICE_ROLE_KEY'>,
): Promise<ConversationInputs> {
  const contactResult = await pool.query<ContactRow>(
    `select conversation.channel_id, conversation.contact_id, contact.status,
            contact.name, contact.name_from_whatsapp, contact.city,
            contact.model_interest_id,
            contact.in_goiania, contact.purchase_type,
            contact.payment_interest, contact.color_interest,
            contact.usage, contact.daily_distance_km
     from public.conversations as conversation
     join public.contacts as contact on contact.id = conversation.contact_id
     where conversation.id = $1`,
    [conversationId],
  );
  const contactRow = contactResult.rows[0];
  if (!contactRow) throw new Error('Conversation was not found.');

  const [messagesResult, previousTurnsResult] = await Promise.all([
    pool.query<HistoryRow>(
      `select id, seq, direction, sender_kind, type, body, caption, transcript,
              created_at, media_path, media_mime, media_size, media_status
       from public.messages
       where conversation_id = $1
         and deleted_at is null
       order by created_at desc, seq desc
       limit 30`,
      [conversationId],
    ),
    pool.query<PreviousTurnRow>(
      `select created_at,
              (error = 'superseded') as superseded,
              case when error is null then output else null end as output,
              tool_calls
       from public.ai_turns
       where conversation_id = $1
         and (error is null or error = 'superseded')
       order by created_at desc
       limit 20`,
      [conversationId],
    ),
  ]);
  const historyRows = [...messagesResult.rows].reverse();
  const previousTurns = [...previousTurnsResult.rows].reverse().map((turn) => {
    const output =
      typeof turn.output === 'object' && turn.output !== null
        ? (turn.output as Record<string, unknown>)
        : {};
    return toPreviousTurn({
      createdAt:
        turn.created_at instanceof Date
          ? turn.created_at.toISOString()
          : new Date(turn.created_at).toISOString(),
      plan: output.plan,
      superseded: turn.superseded === true,
      toolCalls: turn.tool_calls,
    });
  });
  const imageIndexes = historyRows
    .map((message, index) =>
      message.direction === 'in' &&
      message.type === 'image' &&
      message.media_status === 'ready' &&
      message.media_path !== null &&
      message.media_size !== null &&
      message.media_mime
        ?.split(';', 1)[0]
        ?.trim()
        .toLowerCase()
        .startsWith('image/') &&
      Number(message.media_size) <= MAX_IMAGE_BYTES
        ? index
        : -1,
    )
    .filter((index) => index >= 0)
    .slice(-3);
  const imageUrls = new Map<number, string>();

  await Promise.all(
    imageIndexes.map(async (index) => {
      const message = historyRows[index]!;
      const imageUrl = await downloadImageDataUrl(message, config);
      if (imageUrl) imageUrls.set(index, imageUrl);
    }),
  );

  const interest = offerableInventory(inventory).find(
    (item) => item.productId === contactRow.model_interest_id,
  );
  return {
    channelId: contactRow.channel_id,
    contactId: contactRow.contact_id,
    contact: {
      status: contactRow.status,
      name: contactRow.name,
      nameFromProfile: contactRow.name_from_whatsapp,
      city: contactRow.city,
      modelInterest: interest
        ? { productId: interest.productId, label: interest.label }
        : null,
      inGoiania: contactRow.in_goiania,
      purchaseType: contactRow.purchase_type,
      paymentInterest: contactRow.payment_interest,
      colorInterest: contactRow.color_interest,
      usage: contactRow.usage,
      dailyDistanceKm: contactRow.daily_distance_km,
    },
    history: historyRows.map((message, index) => ({
      messageId: message.id,
      direction: message.direction,
      senderKind: message.sender_kind,
      type: message.type,
      body: message.body,
      caption: message.caption,
      transcript: message.transcript,
      imageUrl: imageUrls.get(index) ?? null,
      createdAt:
        message.created_at instanceof Date
          ? message.created_at.toISOString()
          : new Date(message.created_at).toISOString(),
    })),
    previousTurns,
  };
}

async function downloadImageDataUrl(
  message: HistoryRow,
  config: Pick<WorkerConfig, 'SUPABASE_URL' | 'SUPABASE_SERVICE_ROLE_KEY'>,
): Promise<string | null> {
  if (
    !config.SUPABASE_URL ||
    !config.SUPABASE_SERVICE_ROLE_KEY ||
    !message.media_path
  ) {
    return null;
  }

  const objectPath = message.media_path
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const url =
    `${config.SUPABASE_URL.replace(/\/+$/, '')}` +
    `/storage/v1/object/media/${objectPath}`;
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${config.SUPABASE_SERVICE_ROLE_KEY}`,
      apikey: config.SUPABASE_SERVICE_ROLE_KEY,
    },
  });
  if (!response.ok) {
    throw new Error(`Storage image download failed (${response.status}).`);
  }

  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_IMAGE_BYTES) return null;
  const mime = message.media_mime?.split(';', 1)[0]?.trim().toLowerCase();
  if (!mime?.startsWith('image/')) return null;
  return `data:${mime};base64,${bytes.toString('base64')}`;
}
