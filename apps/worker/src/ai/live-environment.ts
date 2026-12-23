import { AiNotAllowedError, offerableInventory } from '@zenthor/ai';
import type {
  AgentEnvironment,
  ContactSnapshot,
  InventoryItem,
} from '@zenthor/ai';
import type { Pool, PoolClient } from 'pg';

type ProductMediaRow = {
  id: string;
};

type UpdatedContactRow = {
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

type VisitRow = {
  visit_id: string;
  starts_at: Date | string;
};

export type LiveEnvironmentOptions = {
  pool: Pool;
  conversationId: string;
  channelId: string;
  contactId: string;
  inventory: InventoryItem[];
  contact: ContactSnapshot;
  nextToolClientId: () => string;
  checkGuard: () => Promise<boolean>;
  onCustomerVisibleSend?: () => void;
};

function snapshotFromRow(
  row: UpdatedContactRow,
  inventory: InventoryItem[],
): ContactSnapshot {
  const model = offerableInventory(inventory).find(
    (item) => item.productId === row.model_interest_id,
  );
  return {
    status: row.status,
    name: row.name,
    nameFromProfile: row.name_from_whatsapp,
    city: row.city,
    modelInterest: model
      ? { productId: model.productId, label: model.label }
      : null,
    inGoiania: row.in_goiania,
    purchaseType: row.purchase_type,
    paymentInterest: row.payment_interest,
    colorInterest: row.color_interest,
    usage: row.usage,
    dailyDistanceKm: row.daily_distance_km,
  };
}

function sqlState(error: unknown): string | null {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return null;
  }
  return typeof error.code === 'string' ? error.code : null;
}

async function rollback(client: PoolClient): Promise<void> {
  try {
    await client.query('rollback');
  } catch {
    return;
  }
}

export function createLiveEnvironment({
  pool,
  conversationId,
  channelId,
  contactId,
  inventory,
  contact: initialContact,
  nextToolClientId,
  checkGuard,
  onCustomerVisibleSend,
}: LiveEnvironmentOptions): AgentEnvironment {
  let contact = structuredClone(initialContact);
  const assertGuard = async () => {
    if (!(await checkGuard())) {
      throw new AiNotAllowedError('human_assigned');
    }
  };

  return {
    async getInventory() {
      return structuredClone(inventory);
    },
    async sendProductPhotos({ productId, variantId, max, caption, intro }) {
      await assertGuard();
      const limit = Math.min(5, Math.max(0, Math.floor(max)));
      if (limit === 0) return { error: 'no_photos' };

      const { rows: media } = await pool.query<ProductMediaRow>(
        `select media.id
         from public.product_media as media
         left join public.product_variants as variant
           on variant.id = media.variant_id
          and variant.product_id = media.product_id
         where media.product_id = $1
           and media.kind = 'image'::public.media_kind
           and (
             $2::uuid is null
             or media.variant_id = $2
             or media.variant_id is null
           )
         order by
           case when media.variant_id = $2::uuid then 0 else 1 end,
           case
             when media.variant_id is null or variant.quantity > 0 then 0
             else 1
           end,
           media.position,
           media.id
         limit $3`,
        [productId, variantId, limit],
      );
      if (media.length === 0) return { error: 'no_photos' };

      const client = await pool.connect();
      try {
        await client.query('begin');
        if (intro !== undefined && intro !== null) {
          await client.query(
            `insert into public.messages (
               conversation_id, channel_id, direction, sender_kind, type,
               status, body, client_id
             ) values (
               $1, $2, 'out', 'ai', 'text', 'queued', $3, $4
             )
             on conflict (client_id) do nothing`,
            [conversationId, channelId, intro, nextToolClientId()],
          );
        }
        for (const [index, photo] of media.entries()) {
          await client.query(
            `insert into public.messages (
               conversation_id, channel_id, direction, sender_kind, type,
               status, caption, source_media_id, client_id
             ) values (
               $1, $2, 'out', 'ai', 'image', 'queued', $3, $4, $5
             )
             on conflict (client_id) do nothing`,
            [
              conversationId,
              channelId,
              index === 0 ? caption : null,
              photo.id,
              nextToolClientId(),
            ],
          );
        }
        await client.query('commit');
      } catch (error) {
        await rollback(client);
        throw error;
      } finally {
        client.release();
      }

      onCustomerVisibleSend?.();
      return { sent: media.length };
    },
    async updateContact(update) {
      await assertGuard();
      const client = await pool.connect();
      let updatedContact: UpdatedContactRow | undefined;
      try {
        await client.query('begin');
        await client.query(
          "select pg_catalog.set_config('app.actor_kind', 'ai', true)",
        );
        const { rows } = await client.query<UpdatedContactRow>(
          `update public.contacts
           set name = coalesce($2, name),
               name_from_whatsapp = case
                 when $11::boolean then false
                 else name_from_whatsapp
               end,
               city = coalesce($3, city),
               model_interest_id = coalesce($4, model_interest_id),
               in_goiania = coalesce($5, in_goiania),
               purchase_type = coalesce($6, purchase_type),
               payment_interest = coalesce($7, payment_interest),
               color_interest = coalesce($8, color_interest),
               usage = coalesce($9, usage),
               daily_distance_km = coalesce($10, daily_distance_km)
           where id = $1
             and anonymized_at is null
         returning name, city, model_interest_id, in_goiania,
                   name_from_whatsapp, purchase_type, payment_interest, color_interest,
                   usage, daily_distance_km, status`,
          [
            contactId,
            update.name ?? null,
            update.city ?? null,
            update.modelInterestProductId ?? null,
            update.inGoiania ?? null,
            update.purchaseType ?? null,
            update.paymentInterest ?? null,
            update.colorInterest ?? null,
            update.usage ?? null,
            update.dailyDistanceKm ?? null,
            update.name !== undefined,
          ],
        );
        updatedContact = rows[0];
        if (!updatedContact) {
          await rollback(client);
          return { error: 'contact_unavailable' };
        }
        await client.query('commit');
      } catch (error) {
        await rollback(client);
        throw error;
      } finally {
        client.release();
      }

      contact = snapshotFromRow(updatedContact, inventory);
      return structuredClone(contact);
    },
    async scheduleVisit({ startsAt, productId }) {
      await assertGuard();
      try {
        const { rows } = await pool.query<VisitRow>(
          `select visit_id, starts_at
           from public.ai_schedule_visit($1::uuid, $2::timestamptz, $3::uuid)`,
          [contactId, startsAt, productId],
        );
        const visit = rows[0];
        if (!visit) throw new Error('Visit scheduling returned no row.');
        return {
          visitId: visit.visit_id,
          startsAt:
            visit.starts_at instanceof Date
              ? visit.starts_at.toISOString()
              : new Date(visit.starts_at).toISOString(),
        };
      } catch (error) {
        if (sqlState(error) === '22023') {
          return {
            error: error instanceof Error ? error.message : 'invalid_visit',
          };
        }
        throw error;
      }
    },
  };
}
