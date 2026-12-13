'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Folder, LoaderCircle, Search, X } from 'lucide-react';
import NextImage from 'next/image';
import { loadConversationGalleryAction } from '@/app/(app)/conversas/gallery-actions';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  buildGalleryCaptions,
  groupGalleryMedia,
  shouldConfirmGallerySend,
  toggleGallerySelection,
  type GallerySendItem,
} from '@/lib/inventory/gallery';
import type { MediaLibrary } from '@/lib/inventory/media';
import { ptBR } from '@/lib/i18n/pt-BR';

const GALLERY_LIBRARY_TTL_MS = 50 * 60 * 1000;

type InventoryGalleryPickerProps = {
  disabled: boolean;
  onSend: (items: readonly GallerySendItem[]) => Promise<void>;
  onToast: (message: string) => void;
  onOpenChange?: (open: boolean) => void;
  open?: boolean;
};

function normalizeSearch(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('pt-BR');
}

function groupMeta(itemCount: number, quantity: number | null) {
  if (quantity === null) return `${itemCount} fotos`;
  if (quantity === 0) return `${itemCount} fotos · sem estoque`;
  return `${itemCount} fotos · ${quantity} no estoque`;
}

export function InventoryGalleryPicker({
  disabled,
  onSend,
  onToast,
  onOpenChange,
  open: controlledOpen,
}: InventoryGalleryPickerProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [library, setLibrary] = useState<MediaLibrary | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [productFilter, setProductFilter] = useState('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [includeCaptions, setIncludeCaptions] = useState(true);
  const loadPromiseRef = useRef<Promise<void> | null>(null);
  const lastLoadedAtRef = useRef<number | null>(null);
  const thumbnailRefreshAttemptsRef = useRef(new Set<string>());
  const searchRef = useRef<HTMLInputElement>(null);

  const updateOpen = useCallback(
    (nextOpen: boolean) => {
      if (controlledOpen === undefined) setInternalOpen(nextOpen);
      onOpenChange?.(nextOpen);
    },
    [controlledOpen, onOpenChange],
  );

  const groups = useMemo(() => groupGalleryMedia(library ?? []), [library]);
  const products = useMemo(
    () =>
      (library ?? []).filter((product) =>
        product.media.some((item) => item.kind === 'image'),
      ),
    [library],
  );
  const allItems = useMemo(
    () => groups.flatMap((group) => group.items),
    [groups],
  );
  const selected = useMemo(
    () =>
      selectedIds.flatMap((id) => {
        const item = allItems.find((candidate) => candidate.id === id);
        return item ? [item] : [];
      }),
    [allItems, selectedIds],
  );
  const normalizedSearch = normalizeSearch(search.trim());
  const visibleGroups = groups.filter((group) => {
    if (productFilter !== 'all' && group.productId !== productFilter) {
      return false;
    }
    if (!normalizedSearch) return true;
    return normalizeSearch(`${group.modelLabel} ${group.label}`).includes(
      normalizedSearch,
    );
  });

  const loadLibrary = useCallback(
    (force = false) => {
      if (loadPromiseRef.current) return;
      const lastLoadedAt = lastLoadedAtRef.current;
      const isStale =
        lastLoadedAt === null ||
        Date.now() - lastLoadedAt > GALLERY_LIBRARY_TTL_MS;
      if (!force && library && !isStale) return;

      setLoading(true);
      const pending = loadConversationGalleryAction()
        .then((nextLibrary) => {
          lastLoadedAtRef.current = Date.now();
          setLibrary(nextLibrary);
        })
        .catch(() => onToast(ptBR.conversations.gallery.loadError))
        .finally(() => {
          setLoading(false);
          loadPromiseRef.current = null;
        });
      loadPromiseRef.current = pending;
    },
    [library, onToast],
  );

  useEffect(() => {
    if (open) loadLibrary();
    else thumbnailRefreshAttemptsRef.current.clear();
  }, [loadLibrary, open]);

  const openPicker = useCallback(() => {
    thumbnailRefreshAttemptsRef.current.clear();
    updateOpen(true);
  }, [updateOpen]);

  const closePicker = useCallback(() => {
    updateOpen(false);
    setConfirmOpen(false);
    thumbnailRefreshAttemptsRef.current.clear();
  }, [updateOpen]);

  const refreshLibraryAfterThumbnailError = useCallback(
    (mediaId: string) => {
      if (thumbnailRefreshAttemptsRef.current.has(mediaId)) return;
      thumbnailRefreshAttemptsRef.current.add(mediaId);
      loadLibrary(true);
    },
    [loadLibrary],
  );

  function toggleItem(mediaId: string) {
    setSelectedIds((current) => {
      const result = toggleGallerySelection(current, mediaId);
      if (result.limitReached) {
        onToast(ptBR.conversations.gallery.limitReached);
      }
      return result.selectedIds;
    });
  }

  async function sendSelected() {
    if (selected.length === 0 || sending) return;

    const captions = buildGalleryCaptions(selected, includeCaptions);
    const items = selected.map((item, index) => ({
      ...item,
      caption: captions[index] ?? '',
    }));

    setSending(true);
    setConfirmOpen(false);
    try {
      await onSend(items);
      setSelectedIds([]);
      closePicker();
    } catch {
      onToast(ptBR.conversations.gallery.sendError);
    } finally {
      setSending(false);
    }
  }

  function requestSend() {
    if (selected.length === 0 || sending) return;
    if (shouldConfirmGallerySend(selectedIds, groups)) {
      setConfirmOpen(true);
      return;
    }
    void sendSelected();
  }

  return (
    <>
      <Button
        aria-expanded={open}
        aria-label={ptBR.conversations.gallery.open}
        className={`size-10 shrink-0 rounded-full p-0 ${open ? 'bg-faixa' : ''}`}
        disabled={disabled}
        onClick={open ? closePicker : openPicker}
        size="icon"
        type="button"
        variant="ghost"
      >
        <Folder aria-hidden="true" size={18} />
      </Button>

      {open ? (
        <section
          aria-label={ptBR.conversations.gallery.title}
          className="absolute bottom-full left-1/2 z-30 mb-3 flex max-h-[min(560px,calc(100vh-160px))] w-[min(520px,calc(100vw-24px))] -translate-x-1/2 flex-col overflow-hidden rounded-[16px] border border-fio bg-branco"
        >
          <header className="shrink-0 border-b border-fio px-4 pt-4">
            <div className="flex items-center gap-2">
              <h2 className="flex-1 text-[16px] font-semibold text-marinho">
                {ptBR.conversations.gallery.title}
              </h2>
              <button
                aria-label={ptBR.conversations.gallery.search}
                className="flex size-8 items-center justify-center rounded-full text-texto2 hover:bg-fundo"
                onClick={() => {
                  setSearchOpen((current) => {
                    if (current) setSearch('');
                    else
                      requestAnimationFrame(() => searchRef.current?.focus());
                    return !current;
                  });
                }}
                type="button"
              >
                <Search aria-hidden="true" size={17} />
              </button>
              <button
                aria-label={ptBR.conversations.gallery.close}
                className="flex size-8 items-center justify-center rounded-full text-texto2 hover:bg-fundo"
                onClick={closePicker}
                type="button"
              >
                <X aria-hidden="true" size={17} />
              </button>
            </div>
            {searchOpen ? (
              <Input
                aria-label={ptBR.conversations.gallery.searchModels}
                className="my-2 h-9 rounded-control bg-fundo text-[13px]"
                onChange={(event) => setSearch(event.target.value)}
                placeholder={ptBR.conversations.gallery.searchModels}
                ref={searchRef}
                value={search}
              />
            ) : null}
            <div className="flex gap-2 overflow-x-auto pb-3 pt-2">
              <button
                aria-pressed={productFilter === 'all'}
                className={`shrink-0 rounded-full border px-3 py-1 text-[12px] font-medium ${
                  productFilter === 'all'
                    ? 'border-marinho bg-marinho text-branco'
                    : 'border-fio text-marinho'
                }`}
                onClick={() => setProductFilter('all')}
                type="button"
              >
                {ptBR.conversations.gallery.all}
              </button>
              {products.map((product) => {
                const label =
                  `${product.model}` +
                  (product.version ? ` ${product.version}` : '');
                return (
                  <button
                    aria-pressed={productFilter === product.id}
                    className={`shrink-0 rounded-full border px-3 py-1 text-[12px] font-medium ${
                      productFilter === product.id
                        ? 'border-marinho bg-marinho text-branco'
                        : 'border-fio text-marinho'
                    }`}
                    key={product.id}
                    onClick={() => setProductFilter(product.id)}
                    type="button"
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <div className="flex border-t border-fio">
              <p className="border-b-2 border-marinho px-1 py-2 text-[12px] font-medium text-marinho">
                {ptBR.conversations.gallery.photoTab}
              </p>
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
            {loading ? (
              <div
                className="flex min-h-40 items-center justify-center text-texto2"
                role="status"
              >
                <LoaderCircle aria-hidden="true" className="animate-spin" />
              </div>
            ) : visibleGroups.length === 0 ? (
              <p className="py-10 text-center text-[13px] text-texto2">
                {library
                  ? ptBR.conversations.gallery.empty
                  : ptBR.conversations.gallery.loadError}
              </p>
            ) : (
              <div className="space-y-4">
                {visibleGroups.map((group) => (
                  <section
                    className={group.outOfStock ? 'opacity-[0.45]' : ''}
                    key={group.key}
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h3 className="truncate text-[12px] font-semibold text-marinho">
                        {group.label}
                      </h3>
                      <span className="shrink-0 text-[11px] text-texto2">
                        {groupMeta(group.items.length, group.quantity)}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      {group.items.map((item, index) => {
                        const isSelected = selectedIds.includes(item.id);
                        return (
                          <button
                            aria-label={`${group.label}, foto ${index + 1}`}
                            aria-pressed={isSelected}
                            className={`relative aspect-[4/3] overflow-hidden rounded-control border bg-fundo ${
                              isSelected
                                ? 'border-marinho ring-1 ring-marinho'
                                : 'border-fio'
                            }`}
                            key={item.id}
                            onClick={() => toggleItem(item.id)}
                            type="button"
                          >
                            <NextImage
                              alt=""
                              className="object-cover"
                              fill
                              onError={() =>
                                refreshLibraryAfterThumbnailError(item.id)
                              }
                              sizes="(max-width: 520px) 22vw, 112px"
                              src={item.signedUrl}
                              unoptimized
                            />
                            {isSelected ? (
                              <span className="absolute right-1.5 top-1.5 flex size-5 items-center justify-center rounded-full bg-marinho text-branco">
                                <Check aria-hidden="true" size={13} />
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>

          <div className="shrink-0 border-t border-fio px-4 py-3">
            <p className="mb-3 text-[11px] leading-[1.4] text-texto2">
              {ptBR.conversations.gallery.stockNotice}
            </p>
            <div className="flex items-center gap-2">
              <Checkbox
                checked={includeCaptions}
                className="size-4"
                id="gallery-model-caption"
                onCheckedChange={(checked) =>
                  setIncludeCaptions(checked === true)
                }
              />
              <label
                className="flex-1 cursor-pointer text-[12px] text-marinho"
                htmlFor="gallery-model-caption"
              >
                {ptBR.conversations.gallery.includeCaption}
              </label>
              <span className="shrink-0 text-[11px] text-texto2">
                {selected.length}{' '}
                {selected.length === 1
                  ? ptBR.conversations.gallery.selectedSingular
                  : ptBR.conversations.gallery.selectedPlural}
              </span>
              <Button
                className="shrink-0 px-3 py-2 text-[12px]"
                disabled={disabled || sending || selected.length === 0}
                onClick={requestSend}
                type="button"
              >
                {sending
                  ? ptBR.conversations.gallery.sending
                  : `${ptBR.conversations.gallery.send} ${selected.length} ${
                      selected.length === 1
                        ? ptBR.conversations.gallery.photoSingular
                        : ptBR.conversations.gallery.photoPlural
                    }`}
              </Button>
            </div>
          </div>
        </section>
      ) : null}

      <Dialog onOpenChange={setConfirmOpen} open={confirmOpen}>
        <DialogContent className="max-w-[420px]">
          <DialogTitle>{ptBR.conversations.gallery.confirmTitle}</DialogTitle>
          <p className="text-[13px] leading-[1.5] text-texto2">
            {ptBR.conversations.gallery.confirmMessage}
          </p>
          <div className="flex justify-end gap-2">
            <Button
              onClick={() => setConfirmOpen(false)}
              type="button"
              variant="secondary"
            >
              {ptBR.conversations.gallery.cancel}
            </Button>
            <Button onClick={() => void sendSelected()} type="button">
              {ptBR.conversations.gallery.confirmSend}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
