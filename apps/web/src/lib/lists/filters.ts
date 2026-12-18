import { z } from 'zod';
import type { ContactFilters } from '@/lib/contacts/filters';
import { ptBR } from '@/lib/i18n/pt-BR';

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidSchema = z
  .string()
  .regex(uuidPattern, { message: ptBR.contacts.validation.invalidId });
const dateSchema = z.string().refine((value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}, ptBR.contacts.savedListFilters.invalidDateFilter);

export const savedListFiltersSchema = z
  .object({
    lost_reason_ids: z.array(uuidSchema).optional(),
    product_ids: z.array(uuidSchema).optional(),
    cities: z
      .array(
        z
          .string()
          .trim()
          .min(1, { message: ptBR.contacts.savedListPage.filterValueRequired }),
      )
      .optional(),
    source_types: z.array(z.enum(['seeds', 'nets', 'spears'])).optional(),
    source_detail_ids: z.array(uuidSchema).optional(),
    assignee_ids: z
      .array(z.union([uuidSchema, z.enum(['none', 'ai'])]))
      .optional(),
    tag_ids: z.array(uuidSchema).optional(),
    stage_ids: z.array(z.union([uuidSchema, z.literal('none')])).optional(),
    date_field: z.enum(['lost_at', 'created_at', 'last_inbound_at']).optional(),
    relative_days: z.number().int().min(1).max(3650).optional(),
    from: dateSchema.optional(),
    to: dateSchema.optional(),
  })
  .strict()
  .superRefine((filters, context) => {
    const hasRelative = filters.relative_days !== undefined;
    const hasFrom = filters.from !== undefined;
    const hasTo = filters.to !== undefined;

    if (
      filters.date_field === undefined
        ? hasRelative || hasFrom || hasTo
        : hasRelative === hasFrom || hasFrom !== hasTo
    ) {
      context.addIssue({
        code: 'custom',
        message: ptBR.contacts.savedListFilters.invalidDateFilter,
      });
    }

    if (filters.from && filters.to && filters.from > filters.to) {
      context.addIssue({
        code: 'custom',
        message: ptBR.contacts.savedListFilters.invalidDateRange,
      });
    }
  });

export type SavedListFilters = z.infer<typeof savedListFiltersSchema>;

export type SavedListFilterLabels = {
  lostReasons?: Readonly<Record<string, string>>;
  products?: Readonly<Record<string, string>>;
  sourceDetails?: Readonly<Record<string, string>>;
  assignees?: Readonly<Record<string, string>>;
  tags?: Readonly<Record<string, string>>;
  stages?: Readonly<Record<string, string>>;
};

export type SavedListFilterChip = {
  key: string;
  label: string;
};

function dateLabel(date: string) {
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}`;
}

function labelFor(
  labels: Readonly<Record<string, string>> | undefined,
  value: string,
) {
  return labels?.[value] ?? value;
}

export function listFiltersToChips(
  filters: SavedListFilters,
  labels: SavedListFilterLabels = {},
): SavedListFilterChip[] {
  const chips: SavedListFilterChip[] = [];

  for (const id of filters.lost_reason_ids ?? []) {
    chips.push({
      key: `lost_reason_ids:${id}`,
      label: ptBR.contacts.savedListFilters.reason(
        labelFor(labels.lostReasons, id),
      ),
    });
  }

  if (filters.date_field && filters.relative_days !== undefined) {
    chips.push({
      key: 'date',
      label: ptBR.contacts.savedListFilters.relativeDate(
        filters.date_field,
        filters.relative_days,
      ),
    });
  } else if (filters.date_field && filters.from && filters.to) {
    chips.push({
      key: 'date',
      label: ptBR.contacts.savedListFilters.dateRange(
        filters.date_field,
        dateLabel(filters.from),
        dateLabel(filters.to),
      ),
    });
  }

  for (const id of filters.product_ids ?? []) {
    chips.push({
      key: `product_ids:${id}`,
      label: ptBR.contacts.savedListFilters.model(
        labelFor(labels.products, id),
      ),
    });
  }

  for (const city of filters.cities ?? []) {
    chips.push({
      key: `cities:${city}`,
      label: ptBR.contacts.savedListFilters.city(city),
    });
  }

  for (const sourceType of filters.source_types ?? []) {
    chips.push({
      key: `source_types:${sourceType}`,
      label: ptBR.contacts.savedListFilters.source(
        ptBR.settings.sources.groups[sourceType],
      ),
    });
  }

  for (const id of filters.source_detail_ids ?? []) {
    chips.push({
      key: `source_detail_ids:${id}`,
      label: ptBR.contacts.savedListFilters.sourceDetail(
        labelFor(labels.sourceDetails, id),
      ),
    });
  }

  for (const assignee of filters.assignee_ids ?? []) {
    const name =
      assignee === 'none'
        ? ptBR.contacts.filters.noAssignee
        : assignee === 'ai'
          ? ptBR.contacts.filters.ai
          : labelFor(labels.assignees, assignee);
    chips.push({
      key: `assignee_ids:${assignee}`,
      label: ptBR.contacts.savedListFilters.assignee(name),
    });
  }

  for (const id of filters.tag_ids ?? []) {
    chips.push({
      key: `tag_ids:${id}`,
      label: ptBR.contacts.savedListFilters.tag(labelFor(labels.tags, id)),
    });
  }

  for (const id of filters.stage_ids ?? []) {
    const name =
      id === 'none'
        ? ptBR.contacts.fields.outsidePipeline
        : labelFor(labels.stages, id);
    chips.push({
      key: `stage_ids:${id}`,
      label: ptBR.contacts.savedListFilters.stage(name),
    });
  }

  return chips;
}

export function contactFiltersToListFilters(
  filters: ContactFilters,
  currentUserId: string,
): SavedListFilters {
  const result: SavedListFilters = {};

  if (filters.etapa === 'fora') {
    result.stage_ids = ['none'];
  } else if (filters.etapa) {
    result.stage_ids = [filters.etapa];
  }

  if (filters.responsavel === 'eu') {
    result.assignee_ids = [currentUserId];
  } else if (filters.responsavel === 'nenhum') {
    result.assignee_ids = ['none'];
  } else if (filters.responsavel === 'ia') {
    result.assignee_ids = ['ai'];
  } else if (filters.responsavel) {
    result.assignee_ids = [filters.responsavel];
  }

  if (filters.origem) result.source_types = [filters.origem];
  if (filters.detalhe) result.source_detail_ids = [filters.detalhe];
  if (filters.modelo) result.product_ids = [filters.modelo];
  if (filters.cidade) result.cities = [filters.cidade];
  if (filters.etiqueta) result.tag_ids = [filters.etiqueta];

  return result;
}
