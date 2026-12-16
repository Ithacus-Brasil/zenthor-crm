'use client';

import { useEffect, useState, useTransition, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ptBR } from '@/lib/i18n/pt-BR';
import {
  listFiltersToChips,
  savedListFiltersSchema,
} from '@/lib/lists/filters';
import type {
  SavedListFilterLabels,
  SavedListFilters,
} from '@/lib/lists/filters';
import { updateSavedListFiltersAction } from '@/app/(app)/contatos/listas/actions';
import { notify } from '@/lib/notify';

type ArrayFilterKey =
  | 'lost_reason_ids'
  | 'product_ids'
  | 'source_types'
  | 'source_detail_ids'
  | 'assignee_ids'
  | 'tag_ids'
  | 'stage_ids';
type FilterField = ArrayFilterKey | 'cities' | 'date';
type FilterOption = { value: string; label: string };

type SavedListFilterOptions = {
  lostReasons: FilterOption[];
  products: FilterOption[];
  sourceDetails: FilterOption[];
  assignees: FilterOption[];
  tags: FilterOption[];
  stages: FilterOption[];
};

type SavedListFilterEditorProps = {
  canEdit: boolean;
  filters: SavedListFilters;
  labels: SavedListFilterLabels;
  listId: string;
  options: SavedListFilterOptions;
};

export function SavedListFilterEditor({
  canEdit,
  filters: initialFilters,
  labels,
  listId,
  options,
}: SavedListFilterEditorProps) {
  const router = useRouter();
  const [filters, setFilters] = useState(initialFilters);
  const [open, setOpen] = useState(false);
  const [selectedField, setSelectedField] = useState<FilterField | null>(null);
  const [selectedValues, setSelectedValues] = useState<string[]>([]);
  const [cityDraft, setCityDraft] = useState('');
  const [dateField, setDateField] =
    useState<NonNullable<SavedListFilters['date_field']>>('lost_at');
  const [dateMode, setDateMode] = useState<'relative' | 'range'>('relative');
  const [relativeDays, setRelativeDays] = useState('60');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();
  const pageLabels = ptBR.contacts.savedListPage;

  useEffect(() => {
    setFilters(initialFilters);
  }, [initialFilters]);

  const arrayDefinitions: {
    key: ArrayFilterKey;
    label: string;
    options: FilterOption[];
  }[] = [
    {
      key: 'lost_reason_ids',
      label: pageLabels.filterReason,
      options: options.lostReasons,
    },
    {
      key: 'product_ids',
      label: pageLabels.filterModel,
      options: options.products,
    },
    {
      key: 'source_types',
      label: pageLabels.filterSource,
      options: (['seeds', 'nets', 'spears'] as const).map((value) => ({
        value,
        label: ptBR.settings.sources.groups[value],
      })),
    },
    {
      key: 'source_detail_ids',
      label: pageLabels.filterSourceDetail,
      options: options.sourceDetails,
    },
    {
      key: 'assignee_ids',
      label: pageLabels.filterAssignee,
      options: options.assignees,
    },
    {
      key: 'tag_ids',
      label: pageLabels.filterTag,
      options: options.tags,
    },
    {
      key: 'stage_ids',
      label: pageLabels.filterStage,
      options: options.stages,
    },
  ];

  function saveFilters(nextFilters: unknown) {
    const parsed = savedListFiltersSchema.safeParse(nextFilters);
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ??
          ptBR.contacts.savedListFilters.invalidDateFilter,
      );
      return false;
    }

    const previous = filters;
    setFilters(parsed.data);
    setError('');
    startTransition(() => {
      void updateSavedListFiltersAction(listId, parsed.data)
        .then((result) => {
          if ('error' in result) {
            setFilters(previous);
            notify.error(result.error);
            return;
          }
          notify.success(pageLabels.filtersSaved);
          router.refresh();
        })
        .catch(() => {
          setFilters(previous);
          notify.error(pageLabels.saveError);
        });
    });
    return true;
  }

  function chooseField(field: FilterField) {
    setSelectedField(field);
    setError('');
    setCityDraft('');
    if (field === 'date') {
      setDateField(filters.date_field ?? 'lost_at');
      setDateMode(filters.from !== undefined ? 'range' : 'relative');
      setRelativeDays(String(filters.relative_days ?? 60));
      setFrom(filters.from ?? '');
      setTo(filters.to ?? '');
      return;
    }
    if (field === 'cities') {
      return;
    }
    setSelectedValues(filters[field] ?? []);
  }

  function applySelectedFilter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedField) return;

    if (selectedField === 'date') {
      const nextFilters: Record<string, unknown> = { ...filters };
      delete nextFilters.relative_days;
      delete nextFilters.from;
      delete nextFilters.to;
      nextFilters.date_field = dateField;
      if (dateMode === 'relative') {
        nextFilters.relative_days = Number(relativeDays);
      } else {
        nextFilters.from = from;
        nextFilters.to = to;
      }
      if (saveFilters(nextFilters)) setSelectedField(null);
      return;
    }

    if (selectedField === 'cities') {
      const city = cityDraft.trim();
      if (!city) {
        setError(pageLabels.filterValueRequired);
        return;
      }
      saveFilters({
        ...filters,
        cities: [...new Set([...(filters.cities ?? []), city])],
      });
      setCityDraft('');
      return;
    }

    const nextFilters: Record<string, unknown> = { ...filters };
    if (selectedValues.length > 0) {
      nextFilters[selectedField] = selectedValues;
    } else {
      delete nextFilters[selectedField];
    }
    saveFilters(nextFilters);
    setSelectedField(null);
  }

  function removeChip(key: string) {
    if (key === 'date') {
      const nextFilters: Record<string, unknown> = { ...filters };
      delete nextFilters.date_field;
      delete nextFilters.relative_days;
      delete nextFilters.from;
      delete nextFilters.to;
      saveFilters(nextFilters);
      return;
    }

    const separator = key.indexOf(':');
    const field = key.slice(0, separator) as ArrayFilterKey | 'cities';
    const value = key.slice(separator + 1);
    const nextFilters: Record<string, unknown> = { ...filters };
    const remaining = (filters[field] ?? []).filter((item) => item !== value);
    if (remaining.length > 0) {
      nextFilters[field] = remaining;
    } else {
      delete nextFilters[field];
    }
    saveFilters(nextFilters);
  }

  const chips = listFiltersToChips(filters, labels);

  return (
    <section aria-label={pageLabels.filter} className="space-y-3">
      {!canEdit ? (
        <p className="text-[12px] text-texto2">{pageLabels.readOnly}</p>
      ) : null}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {chips.map((chip) =>
          canEdit ? (
            <button
              aria-label={`${pageLabels.removeFilter} ${chip.label}`}
              className="inline-flex h-8 max-w-full items-center gap-2 rounded-control border border-fio bg-branco px-3 text-[12px] font-medium text-marinho hover:bg-fundo"
              key={chip.key}
              onClick={() => removeChip(chip.key)}
              type="button"
            >
              <span className="truncate">{chip.label}</span>
              <X aria-hidden="true" className="shrink-0" size={14} />
            </button>
          ) : (
            <span
              className="inline-flex h-8 max-w-full items-center rounded-control border border-fio bg-branco px-3 text-[12px] font-medium text-marinho"
              key={chip.key}
            >
              <span className="truncate">{chip.label}</span>
            </span>
          ),
        )}
        {canEdit ? (
          <div className="relative">
            <Button
              aria-expanded={open}
              aria-haspopup="dialog"
              disabled={pending}
              onClick={() => {
                setOpen((wasOpen) => !wasOpen);
                setSelectedField(null);
                setError('');
              }}
              size="sm"
              variant="ghost"
            >
              {pageLabels.addFilter}
            </Button>
            {open ? (
              <>
                <button
                  aria-label={ptBR.contacts.filters.close}
                  className="fixed inset-0 z-40 cursor-default"
                  onClick={() => setOpen(false)}
                  type="button"
                />
                <div
                  aria-label={pageLabels.filterDialogTitle}
                  className="absolute left-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw_-_24px)] rounded-card border border-fio bg-branco p-4 shadow-floating"
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') setOpen(false);
                  }}
                  role="dialog"
                >
                  {selectedField ? (
                    <form className="space-y-4" onSubmit={applySelectedFilter}>
                      <div className="flex items-center gap-2">
                        <Button
                          className="h-8 px-2"
                          onClick={() => setSelectedField(null)}
                          size="sm"
                          type="button"
                          variant="ghost"
                        >
                          {ptBR.contacts.filters.back}
                        </Button>
                        <h2 className="text-section-title">
                          {selectedField === 'date'
                            ? pageLabels.filterDate
                            : selectedField === 'cities'
                              ? pageLabels.filterCity
                              : arrayDefinitions.find(
                                  ({ key }) => key === selectedField,
                                )?.label}
                        </h2>
                      </div>
                      {selectedField === 'date' ? (
                        <div className="space-y-3">
                          <label className="block space-y-1 text-[12px] font-medium text-marinho">
                            <span>{pageLabels.filterDate}</span>
                            <select
                              aria-label={pageLabels.filterDate}
                              className="h-10 w-full rounded-control border border-fio bg-fundo px-3 text-body text-marinho"
                              onChange={(event) =>
                                setDateField(
                                  event.target.value as NonNullable<
                                    SavedListFilters['date_field']
                                  >,
                                )
                              }
                              value={dateField}
                            >
                              <option value="lost_at">
                                {pageLabels.lostAt}
                              </option>
                              <option value="created_at">
                                {pageLabels.createdAt}
                              </option>
                              <option value="last_inbound_at">
                                {pageLabels.lastInboundAt}
                              </option>
                            </select>
                          </label>
                          <div className="flex gap-2">
                            <Button
                              aria-pressed={dateMode === 'relative'}
                              onClick={() => setDateMode('relative')}
                              size="sm"
                              type="button"
                              variant={
                                dateMode === 'relative'
                                  ? 'primary'
                                  : 'secondary'
                              }
                            >
                              {pageLabels.dateModeRelative}
                            </Button>
                            <Button
                              aria-pressed={dateMode === 'range'}
                              onClick={() => setDateMode('range')}
                              size="sm"
                              type="button"
                              variant={
                                dateMode === 'range' ? 'primary' : 'secondary'
                              }
                            >
                              {pageLabels.dateModeRange}
                            </Button>
                          </div>
                          {dateMode === 'relative' ? (
                            <label className="block space-y-1 text-[12px] font-medium text-marinho">
                              <span>{pageLabels.relativeDays}</span>
                              <Input
                                aria-label={pageLabels.relativeDays}
                                max={3650}
                                min={1}
                                onChange={(event) =>
                                  setRelativeDays(event.target.value)
                                }
                                required
                                type="number"
                                value={relativeDays}
                              />
                            </label>
                          ) : (
                            <div className="grid grid-cols-2 gap-3">
                              <label className="block space-y-1 text-[12px] font-medium text-marinho">
                                <span>{pageLabels.dateRangeFrom}</span>
                                <Input
                                  aria-label={pageLabels.dateRangeFrom}
                                  onChange={(event) =>
                                    setFrom(event.target.value)
                                  }
                                  required
                                  type="date"
                                  value={from}
                                />
                              </label>
                              <label className="block space-y-1 text-[12px] font-medium text-marinho">
                                <span>{pageLabels.dateRangeTo}</span>
                                <Input
                                  aria-label={pageLabels.dateRangeTo}
                                  onChange={(event) =>
                                    setTo(event.target.value)
                                  }
                                  required
                                  type="date"
                                  value={to}
                                />
                              </label>
                            </div>
                          )}
                        </div>
                      ) : selectedField === 'cities' ? (
                        <div className="space-y-3">
                          {filters.cities?.length ? (
                            <p className="text-[12px] text-texto2">
                              {`${pageLabels.selectedValues}: ${filters.cities.join(', ')}`}
                            </p>
                          ) : null}
                          <Input
                            aria-label={pageLabels.filterCity}
                            onChange={(event) =>
                              setCityDraft(event.target.value)
                            }
                            placeholder={pageLabels.cityPlaceholder}
                            value={cityDraft}
                          />
                        </div>
                      ) : (
                        <label className="block space-y-2 text-[12px] font-medium text-marinho">
                          <span>{pageLabels.selectedValues}</span>
                          <select
                            aria-label={pageLabels.selectedValues}
                            className="min-h-28 w-full rounded-control border border-fio bg-fundo px-3 py-2 text-body text-marinho"
                            multiple
                            onChange={(event) => {
                              setSelectedValues(
                                Array.from(
                                  event.currentTarget.selectedOptions,
                                  ({ value }) => value,
                                ),
                              );
                            }}
                            value={selectedValues}
                          >
                            {arrayDefinitions
                              .find(({ key }) => key === selectedField)
                              ?.options.map((option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ))}
                          </select>
                        </label>
                      )}
                      {error ? (
                        <p className="text-[12px] text-alerta" role="alert">
                          {error}
                        </p>
                      ) : null}
                      <Button disabled={pending} type="submit">
                        {pageLabels.apply}
                      </Button>
                    </form>
                  ) : (
                    <div className="space-y-1">
                      <h2 className="mb-2 text-section-title">
                        {pageLabels.filterDialogTitle}
                      </h2>
                      {error ? (
                        <p
                          className="px-3 py-2 text-[12px] text-alerta"
                          role="alert"
                        >
                          {error}
                        </p>
                      ) : null}
                      {arrayDefinitions.map(({ key, label }) => (
                        <button
                          className="block w-full rounded-control px-3 py-2 text-left text-[13px] font-medium text-marinho hover:bg-fundo"
                          key={key}
                          onClick={() => chooseField(key)}
                          type="button"
                        >
                          {label}
                        </button>
                      ))}
                      <button
                        className="block w-full rounded-control px-3 py-2 text-left text-[13px] font-medium text-marinho hover:bg-fundo"
                        onClick={() => chooseField('cities')}
                        type="button"
                      >
                        {pageLabels.filterCity}
                      </button>
                      <button
                        className="block w-full rounded-control px-3 py-2 text-left text-[13px] font-medium text-marinho hover:bg-fundo"
                        onClick={() => chooseField('date')}
                        type="button"
                      >
                        {pageLabels.filterDate}
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
      {canEdit && chips.length === 0 ? (
        <p className="text-[12px] text-texto2">{pageLabels.noFilters}</p>
      ) : null}
      {error && !open ? (
        <p className="text-[12px] text-alerta" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
