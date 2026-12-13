'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  FileText,
  Folder,
  Image as ImageIcon,
  LoaderCircle,
  MapPin,
  Search,
  Video,
  X,
} from 'lucide-react';
import NextImage from 'next/image';
import { loadConversationGalleryAction } from '@/app/(app)/conversas/gallery-actions';
import { loadConversationSavedFilesAction } from '@/app/(app)/estoque/saved-files-actions';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  buildGalleryCaptions,
  filterSavedFilesForPicker,
  groupSavedFilesForPicker,
  groupGalleryMedia,
  pickerSelectionCountLabel,
  pickerSendButtonLabel,
  savedFileMessageType,
  shouldConfirmGallerySend,
  toggleGallerySelection,
  type ConversationPickerSendItem,
  type GalleryMediaItem,
  type GallerySendItem,
} from '@/lib/inventory/gallery';
import type { MediaLibrary } from '@/lib/inventory/media';
import {
  formatSavedFileSize,
  savedFileIconKind,
  savedFileTypeLabel,
} from '@/lib/inventory/saved-files';
import type { SavedFilePickerItem } from '@/lib/inventory/saved-files';
import { ptBR } from '@/lib/i18n/pt-BR';

const GALLERY_LIBRARY_TTL_MS = 50 * 60 * 1000;

type InventoryGalleryPickerProps = {
  disabled: boolean;
  onSend: (items: readonly ConversationPickerSendItem[]) => Promise<void>;
  onToast: (message: string) => void;
  onOpenChange?: (open: boolean) => void;
  open?: boolean;
};

type SelectedPickerItem =
  | { selectionKind: 'photo'; item: GalleryMediaItem }
  | {
      selectionKind: 'saved_file' | 'location';
      item: SavedFilePickerItem;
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
  const [savedFiles, setSavedFiles] = useState<SavedFilePickerItem[] | null>(
    null,
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [productFilter, setProductFilter] = useState('all');
  const [activeTab, setActiveTab] = useState<
    'photos' | 'documents' | 'videos' | 'locations'
  >('photos');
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
  const productFilters = useMemo(() => {
    const labels = new Map<string, string>();
    for (const product of library ?? []) {
      if (product.media.some((item) => item.kind === 'image')) {
        labels.set(
          product.id,
          `${product.model}${product.version ? ` ${product.version}` : ''}`,
        );
      }
    }
    for (const file of savedFiles ?? []) {
      if (
        file.product_id &&
        file.product_label &&
        !labels.has(file.product_id)
      ) {
        labels.set(file.product_id, file.product_label);
      }
    }
    return [...labels].map(([id, label]) => ({ id, label }));
  }, [library, savedFiles]);
  const allItems = useMemo(
    () => groups.flatMap((group) => group.items),
    [groups],
  );
  const selected = useMemo(() => {
    const allSavedFiles = savedFiles ?? [];
    return selectedIds.flatMap((key): SelectedPickerItem[] => {
      const separator = key.indexOf(':');
      const kind = key.slice(0, separator);
      const id = key.slice(separator + 1);
      if (kind === 'photo') {
        const item = allItems.find((candidate) => candidate.id === id);
        return item ? [{ selectionKind: 'photo', item }] : [];
      }
      if (kind === 'saved') {
        const item = allSavedFiles.find((candidate) => candidate.id === id);
        return item
          ? [
              {
                selectionKind:
                  item.kind === 'location' ? 'location' : 'saved_file',
                item,
              },
            ]
          : [];
      }
      return [];
    });
  }, [allItems, savedFiles, selectedIds]);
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
  const fileTab = activeTab === 'photos' ? null : activeTab;
  const visibleSavedGroups = useMemo(() => {
    if (!fileTab) return [];
    const filtered = filterSavedFilesForPicker(
      savedFiles ?? [],
      fileTab,
      productFilter,
    );
    return groupSavedFilesForPicker(
      filtered,
      new Map(
        productFilters.map((product) => [product.id, product.label] as const),
      ),
    ).flatMap((group) => {
      const items = group.items.filter(
        (item) =>
          !normalizedSearch ||
          normalizeSearch(
            `${item.title} ${item.product_label ?? ''} ${item.location?.address ?? ''} ${item.location?.name ?? ''}`,
          ).includes(normalizedSearch),
      );
      return items.length > 0 ? [{ ...group, items }] : [];
    });
  }, [fileTab, normalizedSearch, productFilter, productFilters, savedFiles]);

  const loadLibrary = useCallback(
    (force = false) => {
      if (loadPromiseRef.current) return;
      const lastLoadedAt = lastLoadedAtRef.current;
      const isStale =
        lastLoadedAt === null ||
        Date.now() - lastLoadedAt > GALLERY_LIBRARY_TTL_MS;
      if (!force && library && !isStale) return;

      setLoading(true);
      const pending = Promise.all([
        loadConversationGalleryAction(),
        loadConversationSavedFilesAction(),
      ])
        .then(([nextLibrary, nextSavedFiles]) => {
          lastLoadedAtRef.current = Date.now();
          setLibrary(nextLibrary);
          setSavedFiles(nextSavedFiles);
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
        onToast(ptBR.inventory.savedFiles.selectedLimit);
      }
      return result.selectedIds;
    });
  }

  async function sendSelected() {
    if (selected.length === 0 || sending) return;

    const photoItems = selected.flatMap((selection) =>
      selection.selectionKind === 'photo' ? [selection.item] : [],
    );
    const captions = buildGalleryCaptions(photoItems, includeCaptions);
    let photoIndex = 0;
    const items: ConversationPickerSendItem[] = selected.map((selection) => {
      if (selection.selectionKind === 'photo') {
        const item: GallerySendItem = {
          ...selection.item,
          caption: captions[photoIndex] ?? '',
        };
        photoIndex += 1;
        return { ...item, selectionKind: 'photo' };
      }

      const file = selection.item;
      return {
        selectionKind: file.kind === 'location' ? 'location' : 'saved_file',
        id: file.id,
        savedFileId: file.id,
        title: file.title,
        category: file.category,
        productId: file.product_id,
        productLabel: file.product_label,
        storagePath: file.storage_path,
        type: savedFileMessageType(file),
        mime: file.mime,
        sizeBytes: file.size_bytes,
        fileName: file.file_name,
        signedUrl: file.signed_url,
        location: file.location,
      };
    });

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
              {productFilters.map((product) => {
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
                    {product.label}
                  </button>
                );
              })}
            </div>
            <div
              aria-label={ptBR.conversations.gallery.title}
              className="flex gap-5 overflow-x-auto border-t border-fio"
              role="tablist"
            >
              {[
                {
                  id: 'photos',
                  label: ptBR.inventory.savedFiles.tabPhotos,
                },
                {
                  id: 'documents',
                  label: ptBR.inventory.savedFiles.tabDocuments,
                },
                {
                  id: 'videos',
                  label: ptBR.inventory.savedFiles.tabVideos,
                },
                {
                  id: 'locations',
                  label: ptBR.inventory.savedFiles.tabLocationText,
                },
              ].map((tab) => (
                <button
                  key={tab.id}
                  aria-selected={activeTab === tab.id}
                  className={`shrink-0 border-b-2 px-1 py-2 text-[12px] font-medium ${
                    activeTab === tab.id
                      ? 'border-marinho text-marinho'
                      : 'border-transparent text-texto2'
                  }`}
                  onClick={() => setActiveTab(tab.id as typeof activeTab)}
                  role="tab"
                  type="button"
                >
                  {tab.label}
                </button>
              ))}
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
            ) : fileTab && visibleSavedGroups.length === 0 ? (
              <p className="py-10 text-center text-[13px] text-texto2">
                {savedFiles
                  ? ptBR.inventory.savedFiles.noFiles
                  : ptBR.conversations.gallery.loadError}
              </p>
            ) : !fileTab && visibleGroups.length === 0 ? (
              <p className="py-10 text-center text-[13px] text-texto2">
                {library
                  ? ptBR.conversations.gallery.empty
                  : ptBR.conversations.gallery.loadError}
              </p>
            ) : fileTab ? (
              <div className="space-y-4">
                {visibleSavedGroups.map((group) => (
                  <section key={group.key}>
                    <h3 className="mb-2 truncate text-[12px] font-semibold text-marinho">
                      {group.label}
                    </h3>
                    <div className="space-y-1">
                      {group.items.map((item) => {
                        const selectionKey = `saved:${item.id}`;
                        const isSelected = selectedIds.includes(selectionKey);
                        const iconKind = savedFileIconKind(item);
                        const Icon =
                          iconKind === 'location'
                            ? MapPin
                            : iconKind === 'video'
                              ? Video
                              : iconKind === 'image'
                                ? ImageIcon
                                : FileText;
                        const meta =
                          item.kind === 'location'
                            ? (item.location?.address ??
                              item.location?.name ??
                              '')
                            : `${savedFileTypeLabel(item)} · ${formatSavedFileSize(item.size_bytes)}`;
                        return (
                          <button
                            key={item.id}
                            aria-label={`${item.title}${meta ? `, ${meta}` : ''}`}
                            aria-pressed={isSelected}
                            className={`flex w-full items-center gap-3 rounded-control border px-3 py-2 text-left ${
                              isSelected
                                ? 'border-marinho bg-faixa'
                                : 'border-fio hover:bg-fundo'
                            }`}
                            onClick={() => toggleItem(selectionKey)}
                            type="button"
                          >
                            <Icon
                              aria-hidden="true"
                              className="shrink-0 text-texto2"
                              size={18}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13px] font-medium text-marinho">
                                {item.title}
                              </span>
                              {meta ? (
                                <span className="block truncate text-[11px] text-texto2">
                                  {meta}
                                </span>
                              ) : null}
                            </span>
                            {isSelected ? (
                              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-marinho text-branco">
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
                        const selectionKey = `photo:${item.id}`;
                        const isSelected = selectedIds.includes(selectionKey);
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
                            onClick={() => toggleItem(selectionKey)}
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
            {selected.some((item) => item.selectionKind === 'photo') ? (
              <p className="mb-3 text-[11px] leading-[1.4] text-texto2">
                {ptBR.conversations.gallery.stockNotice}
              </p>
            ) : null}
            <div className="flex items-center gap-2">
              <Checkbox
                checked={
                  selected.some((item) => item.selectionKind === 'photo') &&
                  includeCaptions
                }
                className="size-4"
                id="gallery-model-caption"
                disabled={
                  !selected.some((item) => item.selectionKind === 'photo')
                }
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
                {pickerSelectionCountLabel(selected.length)}
              </span>
              <Button
                className="shrink-0 px-3 py-2 text-[12px]"
                disabled={disabled || sending || selected.length === 0}
                onClick={requestSend}
                type="button"
              >
                {sending
                  ? ptBR.conversations.gallery.sending
                  : pickerSendButtonLabel(selected)}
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
