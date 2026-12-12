'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Search, X } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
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
  const [search, setSearch] = useState(query);
  const [isOpen, setIsOpen] = useState(false);
  const [selectedFilter, setSelectedFilter] =
    useState<ContactFilterDefinition | null>(null);
  const [filterDraft, setFilterDraft] = useState('');

  useEffect(() => {
    setSearch(query);
  }, [query]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams(searchParams.toString());
    const value = search.trim();

    if (value) {
      params.set('q', value);
    } else {
      params.delete('q');
    }

    params.delete('pagina');
    router.push(contactsHref(params));
  }

  function removeFilter(key: ContactFilterKey) {
    const params = new URLSearchParams(searchParams.toString());
    params.delete(key);
    params.delete('pagina');
    router.push(contactsHref(params));
  }

  function chooseFilter(definition: ContactFilterDefinition) {
    setSelectedFilter(definition);
    setFilterDraft(filterValues[definition.key] ?? '');
  }

  function applyFilter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedFilter || !filterDraft.trim()) return;

    const params = new URLSearchParams(searchParams.toString());
    params.set(selectedFilter.key, filterDraft.trim());
    params.delete('pagina');
    router.push(contactsHref(params));
    setIsOpen(false);
    setSelectedFilter(null);
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <form
        className="relative w-full max-w-[280px] shrink-0"
        onSubmit={submitSearch}
      >
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-texto2"
          size={16}
        />
        <Input
          aria-label={ptBR.contacts.filters.search}
          className="h-9 pl-9 text-[13px]"
          name="q"
          onChange={(event) => setSearch(event.target.value)}
          placeholder={ptBR.contacts.filters.search}
          type="search"
          value={search}
        />
      </form>

      {activeFilters.map((filter) => (
        <button
          aria-label={`${ptBR.contacts.filters.remove} ${filter.label}`}
          className="inline-flex h-8 max-w-full items-center gap-2 rounded-control border border-fio bg-branco px-3 text-[12px] font-medium text-marinho hover:bg-fundo"
          key={filter.key}
          onClick={() => removeFilter(filter.key)}
          type="button"
        >
          <span className="truncate">{filter.label}</span>
          <X aria-hidden="true" className="shrink-0" size={14} />
        </button>
      ))}

      <div className="relative">
        <Button
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          onClick={() => {
            setIsOpen((open) => !open);
            setSelectedFilter(null);
          }}
          size="sm"
          variant="ghost"
        >
          + {ptBR.contacts.filters.addFilter}
        </Button>
        {isOpen ? (
          <>
            <button
              aria-label={ptBR.contacts.filters.close}
              className="fixed inset-0 z-40 cursor-default"
              onClick={() => setIsOpen(false)}
              type="button"
            />
            <div
              aria-label={ptBR.contacts.filters.addFilter}
              className="absolute left-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw_-_24px)] rounded-card border border-fio bg-branco p-4 shadow-floating"
              onKeyDown={(event) => {
                if (event.key === 'Escape') setIsOpen(false);
              }}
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
                      onValueChange={(value) =>
                        setFilterDraft(value === '__none__' ? '' : value)
                      }
                      value={filterDraft || '__none__'}
                    >
                      <SelectTrigger aria-label={selectedFilter.label}>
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
                      value={filterDraft}
                    />
                  )}
                  <Button disabled={!filterDraft.trim()} type="submit">
                    {ptBR.contacts.filters.apply}
                  </Button>
                </form>
              ) : (
                <div className="space-y-1">
                  <h2 className="mb-2 text-section-title">
                    {ptBR.contacts.filters.addFilter}
                  </h2>
                  {definitions.map((definition) => (
                    <button
                      className="block w-full rounded-control px-3 py-2 text-left text-[13px] font-medium text-marinho hover:bg-fundo"
                      key={definition.key}
                      onClick={() => chooseFilter(definition)}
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
