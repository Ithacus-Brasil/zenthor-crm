import { z } from 'zod';
import type {
  ContactUpdate,
  AgentConfig,
  ContactSnapshot,
  InventoryItem,
} from './config-snapshot.js';
import { offerableInventory } from './inventory.js';
import { describeModels } from './model-description.js';
import type { ToolCall, ToolDefinition } from './provider.js';
import { contactField, resolveModel } from './slots.js';
import { HANDOFF_REASONS } from './handoff.js';
import type { HandoffReason } from './handoff.js';

export interface AgentEnvironment {
  getInventory(): Promise<InventoryItem[]>;
  sendProductPhotos(a: {
    productId: string;
    variantId: string | null;
    max: number;
  }): Promise<{ sent: number } | { error: string }>;
  recordLineup?(sent: number): void;
  updateContact(
    update: ContactUpdate,
  ): Promise<ContactSnapshot | { error: string }>;
  scheduleVisit(p: {
    startsAt: string;
    productId: string | null;
  }): Promise<{ visitId: string; startsAt: string } | { error: string }>;
}

export type HandoffRequest = {
  reason: HandoffReason;
  qualificationComplete: boolean;
  question: string | null;
  source:
    | 'tool'
    | 'forced_transfer_text'
    | 'forced_price'
    | 'forced_invalid_reply'
    | 'forced_qualified'
    | 'visit_scheduled';
};

export type ToolExecution = {
  result: unknown;
  contact?: ContactSnapshot;
  handoff?: HandoffRequest;
  refreshInventory?: boolean;
  describedText?: string;
};

const nullableString = z.string().nullable();
const nullableBoolean = z.boolean().nullable();
const schemas = {
  get_inventory: z.object({ model: nullableString }).strict(),
  describe_models: z
    .object({
      models: z.array(z.string().min(1).max(60)).max(10).nullable(),
    })
    .strict(),
  send_product_photos: z
    .object({
      model: z.string().min(1),
      color: nullableString,
      max: z.number().int().min(1).max(5),
    })
    .strict(),
  send_lineup: z.object({}).strict(),
  schedule_visit: z
    .object({
      starts_at: z.string().datetime({ offset: true }),
      model: nullableString,
      city: nullableString,
      in_goiania: nullableBoolean,
    })
    .strict(),
  handoff: z
    .object({
      reason: z.enum(HANDOFF_REASONS),
      qualification_complete: z.boolean(),
      question: nullableString,
    })
    .strict(),
} as const;

const stringOrNull = { type: ['string', 'null'] };
const booleanOrNull = { type: ['boolean', 'null'] };
const modelDescription =
  'Nome do modelo exatamente como aparece em "Estoque disponível".';
const colorDescription =
  'Cor exatamente como aparece em "Estoque disponível", ou null para todas.';
const visitCityDescription =
  'Cidade que o cliente disse nesta conversa; null se não disse.';
const visitGoianiaDescription =
  'Se o cliente disse nesta conversa que pode vir a Goiânia; null se não disse.';
const handoffQuestionDescription =
  'Pergunta do cliente que você não soube responder, copiada palavra por palavra; null quando não houver.';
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
    parameters: objectSchema(
      { model: { ...stringOrNull, description: modelDescription } },
      ['model'],
    ),
  },
  {
    name: 'send_product_photos',
    description:
      'Envia fotos de um modelo ao cliente. Use poucas fotos por vez.',
    parameters: objectSchema(
      {
        model: { type: 'string', description: modelDescription },
        color: { ...stringOrNull, description: colorDescription },
        max: { type: 'integer', minimum: 1, maximum: 5 },
      },
      ['model', 'color', 'max'],
    ),
  },
  {
    name: 'send_lineup',
    description:
      'Envia uma foto de cada modelo disponível. Use quando o cliente pedir catálogo, quais modelos, fotos, ou mandar foto de uma moto perguntando se vocês têm.',
    parameters: objectSchema({}, []),
  },
  {
    name: 'describe_models',
    description:
      'Descreve modelos em estoque, uma linha por modelo, com os dados das especificações. Use sempre que for descrever ou comparar dois ou mais modelos. O texto é enviado pelo sistema; não repita os dados nas suas mensagens.',
    parameters: objectSchema(
      {
        models: {
          type: ['array', 'null'],
          items: { type: 'string', minLength: 1, maxLength: 60 },
          maxItems: 10,
        },
      },
      ['models'],
    ),
  },
  {
    name: 'schedule_visit',
    description:
      'Agenda uma visita à loja depois que o cliente confirmar dia e horário.',
    parameters: objectSchema(
      {
        starts_at: { type: 'string', format: 'date-time' },
        model: { ...stringOrNull, description: modelDescription },
        city: { ...stringOrNull, description: visitCityDescription },
        in_goiania: {
          ...booleanOrNull,
          description: visitGoianiaDescription,
        },
      },
      ['starts_at', 'model', 'city', 'in_goiania'],
    ),
  },
  {
    name: 'handoff',
    description:
      'Passa a conversa ao responsável. Use workshop para problemas ou serviços de clientes existentes.',
    parameters: objectSchema(
      {
        reason: {
          type: 'string',
          enum: [...HANDOFF_REASONS],
        },
        qualification_complete: { type: 'boolean' },
        question: {
          ...stringOrNull,
          description: handoffQuestionDescription,
        },
      },
      ['reason', 'qualification_complete', 'question'],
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
    slots: {
      type: 'object',
      properties: {
        name: stringOrNull,
        city: stringOrNull,
        model_interest: stringOrNull,
        color: stringOrNull,
        in_goiania: { type: ['boolean', 'null'] },
        purchase_type: {
          type: ['string', 'null'],
          enum: ['own_use', 'resale', 'wholesale', 'rental', null],
        },
        payment_interest: {
          type: 'array',
          items: {
            type: 'string',
            enum: ['pix', 'credit_card', 'financing', 'other'],
          },
        },
        usage: {
          type: ['string', 'null'],
          enum: ['work', 'leisure', 'both', null],
        },
        daily_distance_km: { type: ['integer', 'null'] },
      },
      required: [
        'name',
        'city',
        'model_interest',
        'color',
        'in_goiania',
        'purchase_type',
        'payment_interest',
        'usage',
        'daily_distance_km',
      ],
      additionalProperties: false,
    },
  },
  required: ['messages', 'notes', 'slots'],
  additionalProperties: false,
};

export const AGENT_PLAN_ZOD_SCHEMA = z
  .object({
    customer_wants: z.string(),
    open_customer_questions: z.array(z.string()),
    goal_now: z.enum([
      'welcome',
      'understand',
      'answer',
      'show',
      'qualify',
      'handoff',
      'close',
    ]),
    ask_slot: z.enum(['name', 'model', 'city']).nullable(),
    ask_style: z.enum(['first', 'rephrase']).nullable(),
    faq_used: z.string().nullable(),
    why: z.string(),
  })
  .strict();

export type AgentPlan = z.infer<typeof AGENT_PLAN_ZOD_SCHEMA>;

export function parseAgentPlan(value: unknown): AgentPlan | null {
  const parsed = AGENT_PLAN_ZOD_SCHEMA.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export const AGENT_RESPONSE_SCHEMA_V2 = {
  type: 'object',
  properties: {
    plan: {
      type: 'object',
      properties: {
        customer_wants: { type: 'string' },
        open_customer_questions: {
          type: 'array',
          items: { type: 'string' },
        },
        goal_now: {
          type: 'string',
          enum: [
            'welcome',
            'understand',
            'answer',
            'show',
            'qualify',
            'handoff',
            'close',
          ],
        },
        ask_slot: {
          type: ['string', 'null'],
          enum: ['name', 'model', 'city', null],
        },
        ask_style: {
          type: ['string', 'null'],
          enum: ['first', 'rephrase', null],
        },
        faq_used: { type: ['string', 'null'] },
        why: { type: 'string' },
      },
      required: [
        'customer_wants',
        'open_customer_questions',
        'goal_now',
        'ask_slot',
        'ask_style',
        'faq_used',
        'why',
      ],
      additionalProperties: false,
    },
    messages: {
      type: 'array',
      items: { type: 'string' },
    },
    slots: AGENT_RESPONSE_SCHEMA.properties.slots,
  },
  required: ['plan', 'messages', 'slots'],
  additionalProperties: false,
};

export const AGENT_RESPONSE_ZOD_SCHEMA = z
  .object({
    messages: z.array(z.string()),
    notes: z.array(z.string()),
    slots: z
      .object({
        name: z.string().nullable(),
        city: z.string().nullable(),
        model_interest: z.string().nullable(),
        color: z.string().nullable(),
        in_goiania: z.boolean().nullable(),
        purchase_type: z
          .enum(['own_use', 'resale', 'wholesale', 'rental'])
          .nullable(),
        payment_interest: z.array(
          z.enum(['pix', 'credit_card', 'financing', 'other']),
        ),
        usage: z.enum(['work', 'leisure', 'both']).nullable(),
        daily_distance_km: z.number().int().nullable(),
      })
      .strict(),
  })
  .strict();

export const AGENT_RESPONSE_ZOD_SCHEMA_V2 = z
  .object({
    plan: AGENT_PLAN_ZOD_SCHEMA,
    messages: z.array(z.string()),
    slots: AGENT_RESPONSE_ZOD_SCHEMA.shape.slots,
  })
  .strict();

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
    .toLocaleLowerCase('pt-BR')
    .replace(/\s+/g, ' ')
    .trim();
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
  contact: ContactSnapshot = {
    status: 'lead',
    name: null,
    city: null,
    modelInterest: null,
    inGoiania: null,
    purchaseType: null,
    paymentInterest: [],
    colorInterest: null,
    usage: null,
    dailyDistanceKm: null,
  },
): Promise<ToolExecution> {
  const parsed = parseArguments(call);
  if (!parsed.success) return { result: { error: 'invalid_arguments' } };

  switch (call.name) {
    case 'get_inventory': {
      const { model } = parsed.data as z.infer<typeof schemas.get_inventory>;
      const search = model?.trim() ? normalizeSearchText(model) : null;
      const items = offerableInventory(inventory).filter(
        (item) =>
          search === null || normalizeSearchText(item.label).includes(search),
      );
      return {
        result: items.map((item) => ({
          model: item.label,
          specs: item.specs,
          ...(config.settings.can_state_prices && item.price !== null
            ? { price: item.price }
            : {}),
          colors: item.colors.map(({ color, quantity }) => ({
            color,
            quantity,
          })),
        })),
      };
    }
    case 'describe_models': {
      const { models } = parsed.data as z.infer<typeof schemas.describe_models>;
      let selected: InventoryItem[];
      if (models && models.length > 0) {
        const selectedIds = new Set<string>();
        for (const model of models) {
          const resolution = resolveModel(model, inventory, {
            includeOutOfStock: true,
          });
          if (resolution && !('error' in resolution)) {
            selectedIds.add(resolution.productId);
          }
        }
        selected = inventory.filter((item) => selectedIds.has(item.productId));
      } else {
        const offerable = offerableInventory(inventory);
        selected = offerable.length > 0 ? offerable : inventory;
      }

      const describable = selected.filter(
        (item) =>
          item.rangeKm != null ||
          item.maxLoadKg != null ||
          Boolean(item.ipRating?.trim()),
      );
      const describedText = describeModels(describable);
      if (!describedText) return { result: { error: 'no_models' } };

      return {
        result: {
          described: describable.map((item) => item.label),
          sent_by_system: true,
        },
        describedText,
      };
    }
    case 'send_product_photos': {
      const args = parsed.data as z.infer<typeof schemas.send_product_photos>;
      const resolution = resolveModel(args.model, inventory);
      if (!resolution) return { result: { error: 'unknown_product' } };
      if ('error' in resolution) return { result: resolution };
      const product = resolution;
      const sourceProduct = inventory.find(
        (item) => item.productId === product.productId,
      );
      if (!sourceProduct) return { result: { error: 'unknown_product' } };
      let variantId: string | null = null;
      const requestedColor = args.color;
      if (requestedColor !== null) {
        const colors = sourceProduct.colors.filter(
          (color) =>
            normalizeSearchText(color.color) ===
            normalizeSearchText(requestedColor),
        );
        if (colors.length !== 1) {
          return { result: { error: 'unknown_product' } };
        }
        const variant = colors[0]!;
        if (variant.quantity <= 0) {
          return { result: { error: 'out_of_stock' } };
        }
        variantId = variant.variantId;
      }
      const result = await environment.sendProductPhotos({
        productId: product.productId,
        variantId,
        max: args.max,
      });
      return {
        result,
        refreshInventory: !isToolError(result),
      };
    }
    case 'send_lineup': {
      const offerable = offerableInventory(inventory);
      if (offerable.length === 0) {
        return { result: { error: 'no_models' } };
      }
      const models: string[] = [];
      let sent = 0;
      for (const item of offerable) {
        for (const color of item.colors.filter(
          ({ quantity }) => quantity > 0,
        )) {
          const result = await environment.sendProductPhotos({
            productId: item.productId,
            variantId: color.variantId,
            max: 1,
          });
          if (isToolError(result) || result.sent === 0) continue;
          sent += result.sent;
          models.push(item.label);
          break;
        }
      }
      if (sent > 0) environment.recordLineup?.(sent);
      return {
        result: { sent, models },
        ...(sent > 0 ? { refreshInventory: true } : {}),
      };
    }
    case 'schedule_visit': {
      const args = parsed.data as z.infer<typeof schemas.schedule_visit>;
      const update: ContactUpdate = {};
      const city = contactField(args.city, 60);
      if (city !== undefined && city !== contact.city) update.city = city;
      if (args.in_goiania !== null && args.in_goiania !== contact.inGoiania) {
        update.inGoiania = args.in_goiania;
      }

      let visitContact = contact;
      if (Object.keys(update).length > 0) {
        const result = await environment.updateContact(update);
        if ('error' in result) return { result };
        visitContact = result;
      }
      const contactResult =
        visitContact === contact ? {} : { contact: visitContact };

      if (visitContact.inGoiania !== true) {
        if (!visitContact.city?.trim()) {
          return { result: { error: 'city_unknown' }, ...contactResult };
        }
        const normalizedCity = normalizeSearchText(visitContact.city);
        if (
          !config.settings.visit_cities.some(
            (visitCity) => normalizeSearchText(visitCity) === normalizedCity,
          )
        ) {
          return { result: { error: 'other_city' }, ...contactResult };
        }
      }
      let product: InventoryItem | null = null;
      if (args.model !== null) {
        const resolution = resolveModel(args.model, inventory);
        if (!resolution) {
          return { result: { error: 'unknown_product' }, ...contactResult };
        }
        if ('error' in resolution) {
          return { result: resolution, ...contactResult };
        }
        product = resolution;
      }
      const result = await environment.scheduleVisit({
        startsAt: args.starts_at,
        productId: product?.productId ?? null,
      });
      if ('error' in result) return { result, ...contactResult };
      return {
        result,
        ...contactResult,
        ...(config.settings.handoff_on_visit_scheduled
          ? {
              handoff: {
                reason: 'visit_scheduled' as const,
                qualificationComplete:
                  visitContact.name !== null &&
                  visitContact.city !== null &&
                  visitContact.modelInterest !== null,
                question: null,
                source: 'visit_scheduled' as const,
              },
            }
          : {}),
      };
    }
    case 'handoff': {
      const args = parsed.data as z.infer<typeof schemas.handoff>;
      return {
        result: { ok: true },
        handoff: {
          reason: args.reason,
          qualificationComplete: args.qualification_complete,
          question: args.question,
          source: 'tool',
        },
      };
    }
    default:
      return { result: { error: 'invalid_arguments' } };
  }
}
