'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { FilterChip } from '@/components/ui/filter-chip';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ptBR } from '@/lib/i18n/pt-BR';

export type ContactFilterKey =
  | 'etapa'
  | 'responsavel'
  | 'origem'
  | 'detalhe'
  | 'modelo'
  | 'cidade'
  | 'etiqueta'
  | 'optout'
  | 'status';

export type ContactFilterDefinition = {
  key: ContactFilterKey;
  label: string;
  options?: { value: string; label: string }[];
};

export type ActiveContactFilter = {
  key: ContactFilterKey;
  label: string;
  removeLabel?: string;
};

type ContactFilterToolbarProps = {
  activeFilters: ActiveContactFilter[];
  definitions: ContactFilterDefinition[];
  filterValues: Partial<Record<ContactFilterKey, string>>;
  query?: string;
};

function contactsHref(params: URLSearchParams) {
  const query = params.toString();
  return query ? `/contatos?${query}` : '/contatos';
}

export function ContactFilterToolbar({
  activeFilters,
  definitions,
  filterValues,
  query = '',
}: ContactFilterToolbarProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const searchParamsValue = searchParams.toString();
  const currentQuery = searchParams.get('q') ?? '';
  const [search, setSearch] = useState(query);
  const [isOpen, setIsOpen] = useState(false);
  const [selectedFilter, setSelectedFilter] =
    useState<ContactFilterDefinition | null>(null);
  const [filterDraft, setFilterDraft] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const addFilterButtonRef = useRef<HTMLButtonElement>(null);
  const firstFilterButtonRef = useRef<HTMLButtonElement>(null);
  const selectedFilterInputRef = useRef<HTMLInputElement>(null);
  const selectedFilterSelectRef = useRef<HTMLButtonElement>(null);
  const pendingSearchRef = useRef<number | null>(null);
  const filterWasOpenRef = useRef(false);

  useEffect(() => {
    if (
      document.activeElement === searchInputRef.current &&
      searchInputRef.current?.value.trim() === query
    ) {
      return;
    }
    setSearch(query);
  }, [query]);

  useEffect(() => {
    const value = search.trim();
    if (value === currentQuery) return;

    const timeout = window.setTimeout(() => {
      const params = new URLSearchParams(searchParamsValue);
      if (value) {
        params.set('q', value);
      } else {
        params.delete('q');
      }
      params.delete('pagina');
      router.replace(contactsHref(params));
      pendingSearchRef.current = null;
    }, 300);
    pendingSearchRef.current = timeout;

    return () => {
      window.clearTimeout(timeout);
      if (pendingSearchRef.current === timeout) {
        pendingSearchRef.current = null;
      }
    };
  }, [currentQuery, router, search, searchParamsValue]);

  useEffect(() => {
    if (!isOpen) {
      if (filterWasOpenRef.current) {
        filterWasOpenRef.current = false;
        addFilterButtonRef.current?.focus();
      }
      return;
    }
    filterWasOpenRef.current = true;
    if (selectedFilter) {
      if (selectedFilter.options) {
        selectedFilterSelectRef.current?.focus();
      } else {
        selectedFilterInputRef.current?.focus();
      }
      return;
    }
    firstFilterButtonRef.current?.focus();
  }, [isOpen, selectedFilter]);

  useEffect(() => {
    if (!isOpen) return;

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setIsOpen(false);
      setSelectedFilter(null);
    }

    document.addEventListener('keydown', closeOnEscape, true);
    return () => document.removeEventListener('keydown', closeOnEscape, true);
  }, [isOpen]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = search.trim();
    if (pendingSearchRef.current !== null) {
      window.clearTimeout(pendingSearchRef.current);
      pendingSearchRef.current = null;
    }
    if (value === currentQuery) return;
    const params = new URLSearchParams(searchParamsValue);
    if (value) {
      params.set('q', value);
    } else {
      params.delete('q');
    }

    params.delete('pagina');
    router.replace(contactsHref(params));
  }

  function removeFilter(key: ContactFilterKey) {
    const params = new URLSearchParams(searchParamsValue);
    params.delete(key);
    params.delete('pagina');
    router.replace(contactsHref(params));
  }

  function clearFiltersHref() {
    const params = new URLSearchParams(searchParamsValue);
    for (const key of [
      'etapa',
      'responsavel',
      'origem',
      'detalhe',
      'modelo',
      'cidade',
      'etiqueta',
      'optout',
      'status',
    ]) {
      params.delete(key);
    }
    params.delete('pagina');
    return contactsHref(params);
  }

  function chooseFilter(definition: ContactFilterDefinition) {
    setSelectedFilter(definition);
    setFilterDraft(filterValues[definition.key] ?? '');
  }

  function closePopover() {
    setIsOpen(false);
    setSelectedFilter(null);
  }

  function applyFilter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedFilter || selectedFilter.options || !filterDraft.trim())
      return;

    const params = new URLSearchParams(searchParamsValue);
    params.set(selectedFilter.key, filterDraft.trim());
    params.delete('pagina');
    router.replace(contactsHref(params));
    closePopover();
  }

  function applySelectFilter(value: string) {
    if (!selectedFilter || value === '__none__') return;

    const params = new URLSearchParams(searchParamsValue);
    params.set(selectedFilter.key, value);
    params.delete('pagina');
    router.replace(contactsHref(params));
    closePopover();
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <form
        className="relative w-full max-w-70 shrink-0"
        onSubmit={submitSearch}
      >
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-texto2"
          size={16}
        />
        <Input
          aria-label={ptBR.contacts.filters.search}
          className="pl-9"
          name="q"
          onChange={(event) => setSearch(event.target.value)}
          placeholder={ptBR.contacts.filters.search}
          ref={searchInputRef}
          type="search"
          value={search}
        />
      </form>

      {activeFilters.map((filter) => (
        <FilterChip
          key={filter.key}
          label={filter.label}
          onRemove={() => removeFilter(filter.key)}
          removeLabel={`${ptBR.contacts.filters.remove} ${filter.removeLabel ?? filter.label.split(':')[0]}`}
        />
      ))}

      {activeFilters.length >= 2 ? (
        <Button asChild variant="ghost">
          <Link href={clearFiltersHref()}>{ptBR.contacts.clearFilters}</Link>
        </Button>
      ) : null}

      <div className="relative">
        <Button
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          ref={addFilterButtonRef}
          className="px-3"
          iconLeft={Plus}
          onClick={() => {
            if (isOpen) {
              closePopover();
              return;
            }
            setIsOpen(true);
            setSelectedFilter(null);
          }}
          variant="ghost"
        >
          {ptBR.contacts.filters.addFilter}
        </Button>
        {isOpen ? (
          <>
            <button
              aria-label={ptBR.contacts.filters.close}
              className="fixed inset-0 z-40 cursor-default"
              onClick={closePopover}
              type="button"
            />
            <div
              aria-label={ptBR.contacts.filters.addFilter}
              className="absolute left-0 top-full z-50 mt-2 w-80 max-w-viewport-inset rounded-card border border-fio bg-branco p-4 shadow-floating"
              role="dialog"
            >
              {selectedFilter ? (
                <form className="space-y-4" onSubmit={applyFilter}>
                  <div className="flex items-center gap-2">
                    <Button
                      aria-label={ptBR.contacts.filters.back}
                      className="h-8 px-2"
                      onClick={() => setSelectedFilter(null)}
                      size="sm"
                      type="button"
                      variant="ghost"
                    >
                      {ptBR.contacts.filters.back}
                    </Button>
                    <h2 className="text-section-title">
                      {selectedFilter.label}
                    </h2>
                  </div>
                  {selectedFilter.options ? (
                    <Select
                      onValueChange={applySelectFilter}
                      value={filterValues[selectedFilter.key] ?? '__none__'}
                    >
                      <SelectTrigger
                        aria-label={selectedFilter.label}
                        ref={selectedFilterSelectRef}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">
                          {ptBR.contacts.filters.selectFilter}
                        </SelectItem>
                        {selectedFilter.options.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      aria-label={selectedFilter.label}
                      onChange={(event) => setFilterDraft(event.target.value)}
                      placeholder={ptBR.contacts.filters.cityPlaceholder}
                      ref={selectedFilterInputRef}
                      value={filterDraft}
                    />
                  )}
                  {selectedFilter.options ? null : (
                    <Button disabled={!filterDraft.trim()} type="submit">
                      {ptBR.contacts.filters.apply}
                    </Button>
                  )}
                </form>
              ) : (
                <div className="space-y-1">
                  <h2 className="mb-2 text-section-title">
                    {ptBR.contacts.filters.addFilter}
                  </h2>
                  {definitions.map((definition, index) => (
                    <button
                      className="block w-full rounded-control px-3 py-2 text-left text-size-label font-medium text-marinho hover:bg-fundo"
                      key={definition.key}
                      onClick={() => chooseFilter(definition)}
                      ref={index === 0 ? firstFilterButtonRef : undefined}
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
    </div>
  );
}
