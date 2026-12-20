'use client';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Tooltip } from '@/components/ui/tooltip';
import { ptBR } from '@/lib/i18n/pt-BR';
import { cn } from '@/lib/utils';
import {
  conversationFilterHref,
  type ConversationFilters,
} from '@/lib/conversations/filters';
import type {
  ConversationProfileOption,
  ConversationStageOption,
} from '@/lib/conversations/page-data';

type AdditionalFilter = 'responsavel' | 'etapa' | 'origem';
type FilterOption = { value: string; label: string };

type ConversationFiltersProps = {
  title?: ReactNode;
  action?: ReactNode;
  filters: ConversationFilters;
  unreadCount: number;
  otherUnreadCount: number;
  stages: ConversationStageOption[];
  profiles: ConversationProfileOption[];
};

export function ConversationFiltersToolbar({
  title,
  action,
  filters,
  unreadCount,
  otherUnreadCount,
  stages,
  profiles,
}: ConversationFiltersProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [search, setSearch] = useState(filters.q ?? '');
  const [isOpen, setIsOpen] = useState(false);
  const [selectedFilter, setSelectedFilter] = useState<AdditionalFilter | null>(
    null,
  );

  useEffect(() => {
    setSearch(filters.q ?? '');
  }, [filters.q]);

  useEffect(() => {
    const value = search.trim();
    if (value === (filters.q ?? '')) return;

    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(searchParams.toString());
      if (value) {
        params.set('q', value);
      } else {
        params.delete('q');
      }
      router.replace(conversationFilterHref(pathname, params), {
        scroll: false,
      });
    }, 300);

    return () => window.clearTimeout(timer);
  }, [filters.q, pathname, router, search, searchParams]);

  function setFocus(focus: ConversationFilters['f']) {
    const params = new URLSearchParams(searchParams.toString());
    if (focus === 'all') {
      params.delete('f');
    } else {
      params.set('f', focus);
    }
    router.push(conversationFilterHref(pathname, params), { scroll: false });
  }

  function setInbox(inbox: 'sales' | 'other') {
    const params = new URLSearchParams(searchParams.toString());
    if (inbox === 'sales') params.delete('inbox');
    else {
      params.set('inbox', inbox);
      if (params.get('f') === 'ai') params.delete('f');
    }
    router.push(conversationFilterHref(pathname, params), { scroll: false });
  }

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams(searchParams.toString());
    const value = search.trim();
    if (value) {
      params.set('q', value);
    } else {
      params.delete('q');
    }
    router.replace(conversationFilterHref(pathname, params), {
      scroll: false,
    });
  }

  const definitions: {
    key: AdditionalFilter;
    label: string;
    options: FilterOption[];
  }[] = [
    {
      key: 'responsavel',
      label: ptBR.conversations.assignee,
      options: [
        { value: 'eu', label: ptBR.contacts.filters.me },
        { value: 'nenhum', label: ptBR.conversations.noAssignee },
        { value: 'ia', label: 'IA' },
        ...profiles.map((profile) => ({
          value: profile.id,
          label: profile.full_name,
        })),
      ],
    },
    {
      key: 'etapa',
      label: ptBR.conversations.stage,
      options: [
        {
          value: 'fora',
          label: ptBR.conversations.outsidePipeline,
        },
        ...stages.map((stage) => ({ value: stage.id, label: stage.name })),
      ],
    },
    {
      key: 'origem',
      label: ptBR.conversations.source,
      options: (['seeds', 'nets', 'spears'] as const).map((source) => ({
        value: source,
        label: ptBR.settings.sources.groups[source],
      })),
    },
  ];

  function optionLabel(key: AdditionalFilter, value: string) {
    return definitions
      .find((definition) => definition.key === key)
      ?.options.find((option) => option.value === value)?.label;
  }

  const activeFilters: { key: AdditionalFilter; label: string }[] = [];
  if (filters.responsavel) {
    activeFilters.push({
      key: 'responsavel',
      label: `${ptBR.conversations.assignee}: ${
        optionLabel('responsavel', filters.responsavel) ?? ptBR.contacts.unknown
      }`,
    });
  }
  if (filters.etapa) {
    activeFilters.push({
      key: 'etapa',
      label: `${ptBR.conversations.stage}: ${
        optionLabel('etapa', filters.etapa) ?? ptBR.contacts.unknown
      }`,
    });
  }
  if (filters.origem) {
    activeFilters.push({
      key: 'origem',
      label: `${ptBR.conversations.source}: ${
        optionLabel('origem', filters.origem) ?? ptBR.contacts.unknown
      }`,
    });
  }

  function removeFilter(key: AdditionalFilter) {
    const params = new URLSearchParams(searchParams.toString());
    params.delete(key);
    router.push(conversationFilterHref(pathname, params), { scroll: false });
  }

  function applyFilter(key: AdditionalFilter, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.set(key, value);
    router.push(conversationFilterHref(pathname, params), { scroll: false });
    setIsOpen(false);
    setSelectedFilter(null);
  }

  const selectedDefinition = definitions.find(
    ({ key }) => key === selectedFilter,
  );

  const filterMenu = (
    <div className="relative shrink-0">
      <Tooltip content={ptBR.conversations.moreFilters}>
        <Button
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          aria-label={ptBR.conversations.moreFilters}
          className={cn(
            'size-10 p-0 text-texto2 hover:text-marinho',
            (isOpen || activeFilters.length > 0) &&
              'border-marinho text-marinho',
          )}
          onClick={() => {
            setIsOpen((open) => !open);
            setSelectedFilter(null);
          }}
          type="button"
          variant="secondary"
        >
          <SlidersHorizontal aria-hidden="true" size={16} />
        </Button>
      </Tooltip>
      {isOpen ? (
        <>
          <button
            aria-label={ptBR.contacts.filters.close}
            className="fixed inset-0 z-40 cursor-default"
            onClick={() => setIsOpen(false)}
            type="button"
          />
          <div
            aria-label={ptBR.conversations.addFilter}
            className="absolute right-0 top-full z-50 mt-2 w-72 max-w-viewport-inset rounded-card border border-fio bg-branco p-2 shadow-floating"
            onKeyDown={(event) => {
              if (event.key === 'Escape') setIsOpen(false);
            }}
            role="dialog"
          >
            {selectedDefinition ? (
              <div className="space-y-1">
                <div className="flex items-center gap-1">
                  <button
                    className="rounded-control px-2 py-1 text-size-caption text-texto2 hover:bg-fundo"
                    onClick={() => setSelectedFilter(null)}
                    type="button"
                  >
                    {ptBR.contacts.filters.back}
                  </button>
                  <h2 className="px-2 py-2 text-section-title">
                    {selectedDefinition.label}
                  </h2>
                </div>
                {selectedDefinition.options.map((option) => (
                  <button
                    className="block w-full rounded-control px-3 py-2 text-left text-size-label font-medium text-marinho hover:bg-fundo"
                    key={option.value}
                    onClick={() =>
                      applyFilter(selectedDefinition.key, option.value)
                    }
                    type="button"
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="space-y-1">
                {definitions.map((definition) => (
                  <button
                    className="block w-full rounded-control px-3 py-2 text-left text-size-label font-medium text-marinho hover:bg-fundo"
                    key={definition.key}
                    onClick={() => setSelectedFilter(definition.key)}
                    type="button"
                  >
                    {definition.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );

  const chipClassName =
    'h-7 min-h-7 shrink-0 px-2.5 py-0 text-size-caption font-medium';

  return (
    <div className="shrink-0 border-b border-fio">
      {title || action ? (
        <div className="flex items-center justify-between gap-3 px-4 pb-3 pt-4">
          {title ? (
            <h1 className="text-page-title text-marinho">{title}</h1>
          ) : null}
          {action ? <div className="ml-auto shrink-0">{action}</div> : null}
        </div>
      ) : null}
      <div className={cn('px-4 pb-3', !title && !action && 'pt-4')}>
        <SegmentedControl
          aria-label={ptBR.conversations.inboxFilterLabel}
          className="grid w-full grid-cols-2"
          onValueChange={(value) => setInbox(value as 'sales' | 'other')}
          options={[
            { value: 'sales', label: ptBR.conversations.inboxSales },
            {
              value: 'other',
              label:
                otherUnreadCount > 0
                  ? `${ptBR.conversations.inboxOther} · ${otherUnreadCount}`
                  : ptBR.conversations.inboxOther,
            },
          ]}
          value={filters.inbox ?? 'sales'}
        />
      </div>

      <div className="flex items-center gap-2 px-4">
        <form className="relative min-w-0 flex-1" onSubmit={applySearch}>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-texto2"
            size={16}
          />
          <Input
            aria-label={ptBR.conversations.search}
            className="pl-9 text-size-label"
            onChange={(event) => setSearch(event.target.value)}
            placeholder={ptBR.conversations.search}
            type="search"
            value={search}
          />
        </form>
        {filterMenu}
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-1.5 px-4 py-3">
        <Chip
          className={chipClassName}
          onClick={() => setFocus('all')}
          selected={filters.f === 'all'}
        >
          {ptBR.conversations.all}
        </Chip>
        <Chip
          className={chipClassName}
          onClick={() => setFocus('unread')}
          selected={filters.f === 'unread'}
        >
          {ptBR.conversations.unread} · {unreadCount}
        </Chip>
        <Chip
          className={chipClassName}
          onClick={() => setFocus('mine')}
          selected={filters.f === 'mine'}
        >
          {ptBR.conversations.mine}
        </Chip>
        {filters.inbox !== 'other' ? (
          <Chip
            className={chipClassName}
            onClick={() => setFocus('ai')}
            selected={filters.f === 'ai'}
          >
            {ptBR.conversations.aiAttending}
          </Chip>
        ) : null}
      </div>

      {activeFilters.length > 0 ? (
        <div className="-mt-1 flex min-w-0 flex-wrap items-center gap-1.5 px-4 pb-3">
          {activeFilters.map(({ key, label }) => (
            <button
              aria-label={`${ptBR.conversations.removeFilter} ${label}`}
              className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border border-fio bg-fundo px-2.5 text-size-caption font-medium text-marinho hover:bg-faixa"
              key={key}
              onClick={() => removeFilter(key)}
              type="button"
            >
              <span className="truncate">{label}</span>
              <X aria-hidden="true" className="shrink-0" size={14} />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
