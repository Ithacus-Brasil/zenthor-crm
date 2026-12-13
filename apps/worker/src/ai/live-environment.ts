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

type CatalogRow = {
  id: string;
  mime: string;
};

type UpdatedContactRow = {
  name: string | null;
  city: string | null;
  model_interest_id: string | null;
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
    name: row.name,
    city: row.city,
    modelInterest: model
      ? { productId: model.productId, label: model.label }
      : null,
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
    async sendProductPhotos({ productId, variantId, max }) {
      await assertGuard();
      const limit = Math.min(5, Math.max(0, Math.floor(max)));
      if (limit === 0) return { error: 'no_photos' };

      const { rows: media } = await pool.query<ProductMediaRow>(
        `select media.id
         from public.product_media as media
         where media.product_id = $1
           and media.kind = 'image'::public.media_kind
           and (
             $2::uuid is null
             or media.variant_id = $2
             or media.variant_id is null
           )
         order by
           case when media.variant_id = $2::uuid then 0 else 1 end,
           media.position,
           media.id
         limit $3`,
        [productId, variantId, limit],
      );
      if (media.length === 0) return { error: 'no_photos' };

      const client = await pool.connect();
      try {
        await client.query('begin');
        for (const photo of media) {
          await client.query(
            `insert into public.messages (
               conversation_id, channel_id, direction, sender_kind, type,
               status, caption, source_media_id, client_id
             ) values (
               $1, $2, 'out', 'ai', 'image', 'queued', null, $3, $4
             )
             on conflict (client_id) do nothing`,
            [conversationId, channelId, photo.id, nextToolClientId()],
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
    async sendCatalog() {
      await assertGuard();
      const { rows } = await pool.query<CatalogRow>(
        `select id, mime
         from public.saved_files
         where category = 'catalog'
           and kind = 'file'
           and ai_can_send
         order by created_at desc, id desc
         limit 1`,
      );
      const catalog = rows[0];
      if (!catalog) return { error: 'no_catalog' };

      const type = catalog.mime.toLowerCase().startsWith('video/')
        ? 'video'
        : catalog.mime.toLowerCase().startsWith('image/')
          ? 'image'
          : 'document';
      await pool.query(
        `insert into public.messages (
           conversation_id, channel_id, direction, sender_kind, type,
           status, saved_file_id, client_id
         ) values ($1, $2, 'out', 'ai', $3, 'queued', $4, $5)
         on conflict (client_id) do nothing`,
        [conversationId, channelId, type, catalog.id, nextToolClientId()],
      );
      onCustomerVisibleSend?.();
      return { sent: 1 };
    },
    async updateContact(update) {
      await assertGuard();
      const client = await pool.connect();
      let updatedContact: UpdatedContactRow;
      try {
        await client.query('begin');
        await client.query(
          "select pg_catalog.set_config('app.actor_kind', 'ai', true)",
        );
        const { rows } = await client.query<UpdatedContactRow>(
          `update public.contacts
           set name = coalesce($2, name),
               city = coalesce($3, city),
               model_interest_id = coalesce($4, model_interest_id)
           where id = $1
           returning name, city, model_interest_id`,
          [
            contactId,
            update.name ?? null,
            update.city ?? null,
            update.modelInterestProductId ?? null,
          ],
        );
        updatedContact = rows[0]!;
        if (!updatedContact) throw new Error('Contact was not found.');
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
