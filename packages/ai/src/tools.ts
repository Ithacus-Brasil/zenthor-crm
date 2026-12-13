import { z } from 'zod';
import type {
  AgentConfig,
  ContactSnapshot,
  InventoryItem,
} from './config-snapshot.js';
import { offerableInventory } from './inventory.js';
import type { ToolCall, ToolDefinition } from './provider.js';

export interface AgentEnvironment {
  getInventory(): Promise<InventoryItem[]>;
  sendProductPhotos(a: {
    productId: string;
    variantId: string | null;
    max: number;
  }): Promise<{ sent: number } | { error: string }>;
  sendCatalog(): Promise<{ sent: number } | { error: string }>;
  updateContact(p: {
    name?: string;
    city?: string;
    modelInterestProductId?: string;
  }): Promise<ContactSnapshot | { error: string }>;
  scheduleVisit(p: {
    startsAt: string;
    productId: string | null;
  }): Promise<{ visitId: string; startsAt: string } | { error: string }>;
}

export type HandoffRequest = {
  reason:
    | 'qualified'
    | 'human_request'
    | 'visit_scheduled'
    | 'negotiation'
    | 'cannot_answer'
    | 'price_question'
    | 'other_city'
    | 'other';
  qualificationComplete: boolean;
  source: 'tool' | 'forced_transfer_text' | 'forced_price';
};

export type ToolExecution = {
  result: unknown;
  handoff?: HandoffRequest;
  contact?: ContactSnapshot;
  refreshInventory?: boolean;
};

const nullableString = z.string().nullable();
const schemas = {
  get_inventory: z.object({ model: nullableString }).strict(),
  send_product_photos: z
    .object({
      product_id: z.string().min(1),
      variant_id: nullableString,
      max: z.number().int().min(1).max(5),
    })
    .strict(),
  send_catalog: z.object({}).strict(),
  update_contact: z
    .object({
      name: nullableString,
      city: nullableString,
      model_interest_product_id: nullableString,
    })
    .strict(),
  schedule_visit: z
    .object({
      starts_at: z.string().datetime({ offset: true }),
      product_id: nullableString,
    })
    .strict(),
  handoff: z
    .object({
      reason: z.enum([
        'qualified',
        'human_request',
        'visit_scheduled',
        'negotiation',
        'cannot_answer',
        'price_question',
        'other_city',
        'other',
      ]),
      qualification_complete: z.boolean(),
    })
    .strict(),
} as const;

const stringOrNull = { type: ['string', 'null'] };
const objectSchema = (
  properties: Record<string, unknown>,
  required: string[],
) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});

export const TOOL_DEFINITIONS: ToolDefinition[] = [
  {
    name: 'get_inventory',
    description:
      'Consulta modelos e cores com estoque. Use antes de falar de disponibilidade.',
    parameters: objectSchema({ model: stringOrNull }, ['model']),
  },
  {
    name: 'send_product_photos',
    description:
      'Envia fotos de um modelo ao cliente. Use poucas fotos por vez.',
    parameters: objectSchema(
      {
        product_id: { type: 'string' },
        variant_id: stringOrNull,
        max: { type: 'integer', minimum: 1, maximum: 5 },
      },
      ['product_id', 'variant_id', 'max'],
    ),
  },
  {
    name: 'send_catalog',
    description: 'Envia o catálogo da loja quando o cliente pedir o catálogo.',
    parameters: objectSchema({}, []),
  },
  {
    name: 'update_contact',
    description:
      'Salva nome, cidade ou modelo de interesse informados pelo cliente.',
    parameters: objectSchema(
      {
        name: stringOrNull,
        city: stringOrNull,
        model_interest_product_id: stringOrNull,
      },
      ['name', 'city', 'model_interest_product_id'],
    ),
  },
  {
    name: 'schedule_visit',
    description:
      'Agenda uma visita à loja depois que o cliente confirmar dia e horário.',
    parameters: objectSchema(
      {
        starts_at: { type: 'string', format: 'date-time' },
        product_id: stringOrNull,
      },
      ['starts_at', 'product_id'],
    ),
  },
  {
    name: 'handoff',
    description: 'Passa a conversa para um vendedor.',
    parameters: objectSchema(
      {
        reason: {
          type: 'string',
          enum: [
            'qualified',
            'human_request',
            'visit_scheduled',
            'negotiation',
            'cannot_answer',
            'price_question',
            'other_city',
            'other',
          ],
        },
        qualification_complete: { type: 'boolean' },
      },
      ['reason', 'qualification_complete'],
    ),
  },
];

export const AGENT_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    messages: {
      type: 'array',
      items: { type: 'string' },
    },
    notes: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: ['messages', 'notes'],
  additionalProperties: false,
};

function parseArguments(
  call: ToolCall,
): { success: true; data: unknown } | { success: false } {
  let value: unknown;
  try {
    value = JSON.parse(call.arguments);
  } catch {
    return { success: false };
  }
  const schema = schemas[call.name as keyof typeof schemas];
  if (!schema) return { success: false };
  const parsed = schema.safeParse(value);
  return parsed.success
    ? { success: true, data: parsed.data }
    : { success: false };
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('pt-BR');
}

function isToolError(
  value: { sent: number } | { error: string },
): value is { error: string } {
  return 'error' in value;
}

export async function executeToolCall(
  call: ToolCall,
  environment: AgentEnvironment,
  config: AgentConfig,
  inventory: InventoryItem[],
): Promise<ToolExecution> {
  const parsed = parseArguments(call);
  if (!parsed.success) return { result: { error: 'invalid_arguments' } };

  switch (call.name) {
    case 'get_inventory': {
      const { model } = parsed.data as z.infer<typeof schemas.get_inventory>;
      const search = model ? normalizeSearchText(model) : null;
      const items = offerableInventory(inventory).filter(
        (item) =>
          search === null || normalizeSearchText(item.label).includes(search),
      );
      return {
        result: items.map((item) => ({
          ...item,
          price: config.settings.can_state_prices ? item.price : null,
        })),
      };
    }
    case 'send_product_photos': {
      const args = parsed.data as z.infer<typeof schemas.send_product_photos>;
      const product = inventory.find(
        (item) => item.productId === args.product_id,
      );
      if (!product) return { result: { error: 'unknown_product' } };
      if (args.variant_id !== null) {
        const variant = product.colors.find(
          (color) => color.variantId === args.variant_id,
        );
        if (!variant) return { result: { error: 'unknown_product' } };
        if (variant.quantity <= 0) {
          return { result: { error: 'out_of_stock' } };
        }
      } else if (offerableInventory([product]).length === 0) {
        return { result: { error: 'unknown_product' } };
      }
      const result = await environment.sendProductPhotos({
        productId: args.product_id,
        variantId: args.variant_id,
        max: args.max,
      });
      return {
        result,
        refreshInventory: !isToolError(result),
      };
    }
    case 'send_catalog': {
      return { result: await environment.sendCatalog() };
    }
    case 'update_contact': {
      const args = parsed.data as z.infer<typeof schemas.update_contact>;
      const modelInterestProductId = args.model_interest_product_id;
      if (
        modelInterestProductId !== null &&
        !offerableInventory(inventory).some(
          (item) => item.productId === modelInterestProductId,
        )
      ) {
        return { result: { error: 'unknown_product' } };
      }
      const update: {
        name?: string;
        city?: string;
        modelInterestProductId?: string;
      } = {};
      const name = args.name?.trim().slice(0, 80);
      const city = args.city?.trim().slice(0, 60);
      if (name) update.name = name;
      if (city) update.city = city;
      if (modelInterestProductId) {
        update.modelInterestProductId = modelInterestProductId;
      }
      const result = await environment.updateContact(update);
      return 'error' in result ? { result } : { result, contact: result };
    }
    case 'schedule_visit': {
      const args = parsed.data as z.infer<typeof schemas.schedule_visit>;
      if (
        args.product_id !== null &&
        !inventory.some((item) => item.productId === args.product_id)
      ) {
        return { result: { error: 'invalid_arguments' } };
      }
      return {
        result: await environment.scheduleVisit({
          startsAt: args.starts_at,
          productId: args.product_id,
        }),
      };
    }
    case 'handoff': {
      const args = parsed.data as z.infer<typeof schemas.handoff>;
      return {
        result: { ok: true },
        handoff: {
          reason: args.reason,
          qualificationComplete: args.qualification_complete,
          source: 'tool',
        },
      };
    }
    default:
      return { result: { error: 'invalid_arguments' } };
  }
}
