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
  source:
    | 'tool'
    | 'forced_transfer_text'
    | 'forced_price'
    | 'forced_qualified'
    | 'visit_scheduled';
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
      model: z.string().min(1),
      color: nullableString,
      max: z.number().int().min(1).max(5),
    })
    .strict(),
  send_catalog: z.object({}).strict(),
  update_contact: z
    .object({
      name: nullableString,
      city: nullableString,
      model_interest: nullableString,
    })
    .strict(),
  schedule_visit: z
    .object({
      starts_at: z.string().datetime({ offset: true }),
      model: nullableString,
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
const modelDescription =
  'Nome do modelo exatamente como aparece em "Estoque disponível".';
const colorDescription =
  'Cor exatamente como aparece em "Estoque disponível", ou null para todas.';
const unchangedContactValues = new Set([
  '',
  'nao informado',
  'nao informada',
  'desconhecido',
]);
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
        model_interest: { ...stringOrNull, description: modelDescription },
      },
      ['name', 'city', 'model_interest'],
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
      },
      ['starts_at', 'model'],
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
    .toLocaleLowerCase('pt-BR')
    .replace(/\s+/g, ' ')
    .trim();
}

function modelName(product: InventoryItem): string {
  const brand = normalizeSearchText(product.brand);
  const label = normalizeSearchText(product.label);
  return brand && label.startsWith(`${brand} `)
    ? label.slice(brand.length + 1)
    : label;
}

function customerMentionedModel(
  product: InventoryItem,
  customerTexts: string[],
  inventory: InventoryItem[],
): boolean {
  const name = modelName(product);
  const firstToken = name.split(' ')[0];
  if (!name || !firstToken) return false;

  const escape = (value: string) =>
    value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const phrasePattern = new RegExp(
    `(?<![\\p{L}\\d])${escape(name)}(?![\\p{L}\\d])`,
    'u',
  );
  const tokenPattern = new RegExp(
    `(?<![\\p{L}\\d])${escape(firstToken)}(?![\\p{L}\\d])`,
    'u',
  );
  const firstTokenIsUnique = inventory.every(
    (item) =>
      item.productId === product.productId ||
      modelName(item).split(' ')[0] !== firstToken,
  );

  return customerTexts.some((text) => {
    const normalized = normalizeSearchText(text);
    return (
      phrasePattern.test(normalized) ||
      (firstTokenIsUnique && tokenPattern.test(normalized))
    );
  });
}

function contactField(
  value: string | null,
  maxLength: number,
): string | undefined {
  if (value === null) return undefined;
  const trimmed = value.trim();
  if (unchangedContactValues.has(normalizeSearchText(trimmed))) {
    return undefined;
  }
  return trimmed.slice(0, maxLength) || undefined;
}

function resolveModel(
  value: string,
  inventory: InventoryItem[],
): InventoryItem | { error: 'out_of_stock' } | null {
  const search = normalizeSearchText(value);
  if (!search) return null;

  const exact = inventory.filter(
    (item) => normalizeSearchText(item.label) === search,
  );
  if (exact.length === 1) {
    const product = exact[0]!;
    return offerableInventory([product]).length > 0
      ? product
      : { error: 'out_of_stock' };
  }
  if (exact.length > 1) return null;

  const offerable = offerableInventory(inventory);
  const withoutBrand = offerable.filter((item) => {
    const brand = normalizeSearchText(item.brand);
    const label = normalizeSearchText(item.label);
    return (
      brand !== '' &&
      label.startsWith(`${brand} `) &&
      label.slice(brand.length + 1) === search
    );
  });
  if (withoutBrand.length === 1) return withoutBrand[0]!;
  if (withoutBrand.length > 1) return null;

  const containing = offerable.filter((item) =>
    normalizeSearchText(item.label).includes(search),
  );
  return containing.length === 1 ? containing[0]! : null;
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
  customerTexts: string[] = [],
  contact: ContactSnapshot = { name: null, city: null, modelInterest: null },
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
    case 'send_catalog': {
      return { result: await environment.sendCatalog() };
    }
    case 'update_contact': {
      const args = parsed.data as z.infer<typeof schemas.update_contact>;
      let modelInterest: InventoryItem | null = null;
      if (args.model_interest !== null) {
        const resolution = resolveModel(args.model_interest, inventory);
        if (!resolution) return { result: { error: 'unknown_product' } };
        if ('error' in resolution) return { result: resolution };
        modelInterest = resolution;
      }
      const modelNotSaid =
        modelInterest !== null &&
        !customerMentionedModel(modelInterest, customerTexts, inventory);
      const update: {
        name?: string;
        city?: string;
        modelInterestProductId?: string;
      } = {};
      const name = contactField(args.name, 80);
      const city = contactField(args.city, 60);
      if (name !== undefined) update.name = name;
      if (city !== undefined) update.city = city;
      if (modelInterest && !modelNotSaid) {
        update.modelInterestProductId = modelInterest.productId;
      }
      const result = await environment.updateContact(update);
      if (modelNotSaid) {
        return 'error' in result
          ? { result: { error: 'not_said_by_customer' } }
          : { result: { error: 'not_said_by_customer' }, contact: result };
      }
      return 'error' in result ? { result } : { result, contact: result };
    }
    case 'schedule_visit': {
      const args = parsed.data as z.infer<typeof schemas.schedule_visit>;
      if (!contact.city?.trim()) {
        return { result: { error: 'city_unknown' } };
      }
      const city = normalizeSearchText(contact.city);
      if (
        !config.settings.visit_cities.some(
          (visitCity) => normalizeSearchText(visitCity) === city,
        )
      ) {
        return { result: { error: 'other_city' } };
      }
      let product: InventoryItem | null = null;
      if (args.model !== null) {
        const resolution = resolveModel(args.model, inventory);
        if (!resolution) return { result: { error: 'unknown_product' } };
        if ('error' in resolution) return { result: resolution };
        product = resolution;
      }
      const result = await environment.scheduleVisit({
        startsAt: args.starts_at,
        productId: product?.productId ?? null,
      });
      if ('error' in result) return { result };
      return {
        result,
        ...(config.settings.handoff_on_visit_scheduled
          ? {
              handoff: {
                reason: 'visit_scheduled' as const,
                qualificationComplete:
                  contact.name !== null &&
                  contact.city !== null &&
                  contact.modelInterest !== null,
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
          source: 'tool',
        },
      };
    }
    default:
      return { result: { error: 'invalid_arguments' } };
  }
}
