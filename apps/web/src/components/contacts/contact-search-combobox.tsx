'use client';

import { formatPhoneBR } from '@zenthor/core';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { searchVisitContactsAction } from '@/app/(app)/agenda/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { VisitContactOption } from '@/lib/visits/types';

type SearchAction = (
  query: string,
) => Promise<{ contacts: VisitContactOption[]; error?: string }>;

type ContactSearchComboboxProps = {
  contact: VisitContactOption | null;
  disabled?: boolean;
  contactHref?: string;
  id: string;
  label?: string;
  locked?: boolean;
  onChange: (contact: VisitContactOption | null) => void;
  searchAction?: SearchAction;
};

function contactLabel(contact: VisitContactOption) {
  return (
    contact.name || (contact.phone ? formatPhoneBR(contact.phone) : 'Contato')
  );
}

export function ContactSearchCombobox({
  contact,
  contactHref,
  disabled = false,
  id,
  label = 'Contato',
  locked = false,
  onChange,
  searchAction = searchVisitContactsAction,
}: ContactSearchComboboxProps) {
  const [searchValue, setSearchValue] = useState('');
  const [searchResults, setSearchResults] = useState<VisitContactOption[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    if (searchValue.trim().length < 2) {
      setSearchResults([]);
      setSearchError(null);
      setSearching(false);
      return;
    }

    let active = true;
    const timer = window.setTimeout(() => {
      setSearching(true);
      void searchAction(searchValue.trim()).then((result) => {
        if (!active) return;
        setSearchResults(result.contacts);
        setSearchError(result.error ?? null);
        setSearching(false);
      });
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [searchAction, searchValue]);

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {contact ? (
        <div className="flex items-center justify-between rounded-control border border-fio bg-fundo px-3 py-2">
          <div className="min-w-0">
            {contactHref ? (
              <Link
                className="block truncate text-[13px] font-semibold text-marinho underline underline-offset-2"
                href={contactHref}
              >
                {contactLabel(contact)}
              </Link>
            ) : (
              <p className="truncate text-[13px] font-semibold text-marinho">
                {contactLabel(contact)}
              </p>
            )}
            {contact.phone ? (
              <p className="text-[12px] text-texto2">
                {formatPhoneBR(contact.phone)}
              </p>
            ) : null}
          </div>
          {!locked ? (
            <Button
              disabled={disabled}
              onClick={() => {
                onChange(null);
                setSearchOpen(true);
              }}
              size="sm"
              type="button"
              variant="ghost"
            >
              Trocar
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="relative">
          <Input
            aria-autocomplete="list"
            aria-controls={`${id}-results`}
            aria-expanded={searchOpen}
            autoComplete="off"
            disabled={disabled}
            id={id}
            onChange={(event) => {
              setSearchValue(event.target.value);
              setSearchOpen(true);
            }}
            onFocus={() => setSearchOpen(true)}
            placeholder="Buscar por nome ou telefone"
            role="combobox"
            value={searchValue}
          />
          {searchOpen && searchValue.trim().length >= 2 ? (
            <div
              className="absolute inset-x-0 top-full z-20 mt-1 max-h-52 overflow-y-auto rounded-control border border-fio bg-branco p-1 shadow-floating"
              id={`${id}-results`}
              role="listbox"
            >
              {searching ? (
                <p className="px-3 py-2 text-[13px] text-texto2">Buscando…</p>
              ) : searchError ? (
                <p className="px-3 py-2 text-[13px] text-alerta">
                  {searchError}
                </p>
              ) : searchResults.length > 0 ? (
                searchResults.map((result) => (
                  <button
                    aria-selected={false}
                    className="flex w-full flex-col items-start rounded-control px-3 py-2 text-left hover:bg-faixa focus-visible:bg-faixa focus-visible:outline-none"
                    key={result.id}
                    onClick={() => {
                      onChange(result);
                      setSearchValue('');
                      setSearchResults([]);
                      setSearchOpen(false);
                      setSearchError(null);
                    }}
                    role="option"
                    type="button"
                  >
                    <span className="text-[13px] font-medium text-marinho">
                      {contactLabel(result)}
                    </span>
                    {result.phone ? (
                      <span className="text-[12px] text-texto2">
                        {formatPhoneBR(result.phone)}
                      </span>
                    ) : null}
                  </button>
                ))
              ) : (
                <p className="px-3 py-2 text-[13px] text-texto2">
                  Nenhum contato encontrado.
                </p>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
