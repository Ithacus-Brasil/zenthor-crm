import { offerableInventory } from './inventory.js';
import type {
  ContactSnapshot,
  ContactUpdate,
  InventoryItem,
  ReplySlots,
} from './config-snapshot.js';

const purchaseTypes = new Set(['own_use', 'resale', 'wholesale', 'rental']);
const paymentInterests = new Set(['pix', 'credit_card', 'financing', 'other']);
const usages = new Set(['work', 'leisure', 'both']);
const unchangedContactValues = new Set([
  '',
  'nao informado',
  'nao informada',
  'desconhecido',
]);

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

function modelMatchPatterns(
  product: InventoryItem,
  inventory: InventoryItem[],
) {
  const name = modelName(product);
  const firstToken = name.split(' ')[0];
  if (!name || !firstToken) return null;

  const escape = (value: string) =>
    value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = (value: string, flags: string) =>
    new RegExp(`(?<![\\p{L}\\d])${escape(value)}(?![\\p{L}\\d])`, flags);
  const firstTokenIsUnique = inventory.every(
    (item) =>
      item.productId === product.productId ||
      modelName(item).split(' ')[0] !== firstToken,
  );

  return {
    phrasePattern: pattern(name, 'u'),
    phrasePatternGlobal: pattern(name, 'gu'),
    firstTokenPattern: pattern(firstToken, 'u'),
    firstTokenPatternGlobal: pattern(firstToken, 'gu'),
    firstTokenIsUnique,
  };
}

export function customerMentionedModel(
  product: InventoryItem,
  customerTexts: string[],
  inventory: InventoryItem[],
): boolean {
  const patterns = modelMatchPatterns(product, inventory);
  if (patterns === null) return false;

  return customerTexts.some((text) => {
    const normalized = normalizeSearchText(text);
    return (
      patterns.phrasePattern.test(normalized) ||
      (patterns.firstTokenIsUnique &&
        patterns.firstTokenPattern.test(normalized))
    );
  });
}

export function mentionedModelIds(
  texts: string[],
  inventory: InventoryItem[],
): Set<string> {
  const models = inventory
    .map((item) => ({
      item,
      name: modelName(item),
      patterns: modelMatchPatterns(item, inventory),
    }))
    .sort((left, right) => right.name.length - left.name.length);
  const mentioned = new Set<string>();

  for (const text of texts) {
    let workingText = normalizeSearchText(text);
    for (const { item, patterns } of models) {
      if (patterns === null) continue;
      const phraseMatched = patterns.phrasePattern.test(workingText);
      const firstTokenMatched =
        patterns.firstTokenIsUnique &&
        patterns.firstTokenPattern.test(workingText);
      if (!phraseMatched && !firstTokenMatched) continue;

      mentioned.add(item.productId);
      if (phraseMatched) {
        workingText = workingText.replace(patterns.phrasePatternGlobal, ' ');
      } else {
        workingText = workingText.replace(
          patterns.firstTokenPatternGlobal,
          ' ',
        );
      }
    }
  }

  return mentioned;
}

export function resolveModel(
  value: string,
  inventory: InventoryItem[],
  { includeOutOfStock = false }: { includeOutOfStock?: boolean } = {},
): InventoryItem | { error: 'out_of_stock' } | null {
  const search = normalizeSearchText(value);
  if (!search) return null;

  const exact = inventory.filter(
    (item) => normalizeSearchText(item.label) === search,
  );
  if (exact.length === 1) {
    const product = exact[0]!;
    return includeOutOfStock || offerableInventory([product]).length > 0
      ? product
      : { error: 'out_of_stock' };
  }
  if (exact.length > 1) return null;

  const candidates = includeOutOfStock
    ? inventory
    : offerableInventory(inventory);
  const withoutBrand = candidates.filter((item) => {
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

  const containing = candidates.filter((item) =>
    normalizeSearchText(item.label).includes(search),
  );
  return containing.length === 1 ? containing[0]! : null;
}

export function contactField(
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

export function applySlots(
  raw: ReplySlots,
  {
    contact,
    inventory,
    customerTexts,
  }: {
    contact: ContactSnapshot;
    inventory: InventoryItem[];
    customerTexts: string[];
  },
): ContactUpdate {
  const update: ContactUpdate = {};
  const name = contactField(raw.name, 80);
  const city = contactField(raw.city, 60);
  const color = raw.color?.trim().slice(0, 60);

  if (name !== undefined && name !== contact.name) update.name = name;
  if (city !== undefined && city !== contact.city) update.city = city;
  if (color && color !== contact.colorInterest) {
    update.colorInterest = color;
  }
  if (raw.in_goiania !== null && raw.in_goiania !== contact.inGoiania) {
    update.inGoiania = raw.in_goiania;
  }

  if (
    raw.purchase_type !== null &&
    purchaseTypes.has(raw.purchase_type) &&
    raw.purchase_type !== contact.purchaseType
  ) {
    update.purchaseType = raw.purchase_type;
  }

  const paymentInterest = [
    ...new Set([
      ...contact.paymentInterest.filter((value) => paymentInterests.has(value)),
      ...raw.payment_interest.filter((value) => paymentInterests.has(value)),
    ]),
  ];
  if (
    paymentInterest.length !== contact.paymentInterest.length ||
    paymentInterest.some(
      (value, index) => value !== contact.paymentInterest[index],
    )
  ) {
    update.paymentInterest =
      paymentInterest as ContactUpdate['paymentInterest'];
  }

  if (
    raw.usage !== null &&
    usages.has(raw.usage) &&
    raw.usage !== contact.usage
  ) {
    update.usage = raw.usage;
  }

  if (
    typeof raw.daily_distance_km === 'number' &&
    Number.isFinite(raw.daily_distance_km)
  ) {
    const dailyDistanceKm = Math.round(raw.daily_distance_km);
    if (
      dailyDistanceKm >= 0 &&
      dailyDistanceKm <= 1000 &&
      dailyDistanceKm !== contact.dailyDistanceKm
    ) {
      update.dailyDistanceKm = dailyDistanceKm;
    }
  }

  if (raw.model_interest !== null) {
    const model = resolveModel(raw.model_interest, inventory, {
      includeOutOfStock: true,
    });
    if (
      model !== null &&
      !('error' in model) &&
      model.productId !== contact.modelInterest?.productId &&
      customerMentionedModel(model, customerTexts, inventory)
    ) {
      update.modelInterestProductId = model.productId;
    }
  }

  return update;
}
