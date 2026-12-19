'use client';

import Image from 'next/image';
import {
  GripVertical,
  Image as ImageIcon,
  Play,
  Upload,
  X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  deleteProductMediaAction,
  registerProductMediaAction,
  reorderProductMediaAction,
} from '@/app/(app)/estoque/media-actions';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Input } from '@/components/ui/input';
import { Tag } from '@/components/ui/tag';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';
import {
  buildMediaPath,
  type MediaGroup,
  validateInventoryPhotoFiles,
} from '@/lib/inventory/media';
import { createClient } from '@/lib/supabase/client';

type UploadProgress = {
  current: number;
  total: number;
};

export function InventoryGallery({
  editable,
  groups,
  loadError = false,
  productId,
  productModel,
}: {
  editable: boolean;
  groups: MediaGroup[];
  loadError?: boolean;
  productId: string;
  productModel: string;
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const visibleGroups = useMemo(
    () =>
      groups
        .filter((group) => group.key !== 'general' || group.items.length > 0)
        .sort((left, right) =>
          left.key === 'general' ? 1 : right.key === 'general' ? -1 : 0,
        ),
    [groups],
  );
  const defaultGroupKey = visibleGroups[0]?.key ?? '';
  const [selectedKey, setSelectedKey] = useState(defaultGroupKey);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [draggedPhotoId, setDraggedPhotoId] = useState<string | null>(null);
  const [unavailablePhotoIds, setUnavailablePhotoIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const handleRefs = useRef(new Map<string, HTMLButtonElement>());
  const selectedGroup =
    visibleGroups.find((group) => group.key === selectedKey) ??
    visibleGroups[0];

  useEffect(() => {
    if (!visibleGroups.some((group) => group.key === selectedKey)) {
      setSelectedKey(visibleGroups[0]?.key ?? '');
    }
  }, [selectedKey, visibleGroups]);

  async function uploadFiles(files: File[]) {
    if (files.length === 0 || busy || !selectedGroup) {
      return;
    }

    setError(null);
    const validationError = validateInventoryPhotoFiles(files);

    if (validationError) {
      setError(validationError);
      return;
    }

    const supabase = createClient();
    let changed = false;
    let failure: string | null = null;
    setBusy(true);

    try {
      for (const [index, file] of files.entries()) {
        setProgress({ current: index + 1, total: files.length });
        const storagePath = buildMediaPath(productId, file);
        const { error: uploadError } = await supabase.storage
          .from('inventory')
          .upload(storagePath, file, { contentType: file.type });

        if (uploadError) {
          failure = ptBR.inventory.media.uploadError;
          break;
        }

        const result = await registerProductMediaAction({
          productId,
          variantId: selectedGroup.key === 'general' ? null : selectedGroup.key,
          storagePath,
          mime: file.type,
        });

        if (!result.ok) {
          const { error: cleanupError } = await supabase.storage
            .from('inventory')
            .remove([storagePath]);

          if (cleanupError) {
            console.error('Failed to clean up unregistered inventory media', {
              storagePath,
              error: cleanupError,
            });
          }

          failure = result.error || ptBR.inventory.media.registerError;
          break;
        }

        changed = true;
      }
    } catch {
      failure = ptBR.inventory.media.uploadError;
    } finally {
      setProgress(null);
      setBusy(false);

      if (changed) {
        router.refresh();
      }
      if (failure) {
        notify.error(failure);
      } else if (changed) {
        notify.success(ptBR.inventory.media.uploaded);
      }
    }
  }

  async function deleteMedia(id: string) {
    if (busy || !window.confirm(ptBR.inventory.media.deleteConfirm)) {
      return;
    }

    setError(null);
    setBusy(true);

    try {
      const result = await deleteProductMediaAction(id);

      if (!result.ok) {
        notify.error(result.error);
      } else {
        notify.success(ptBR.inventory.media.deleted);
        router.refresh();
      }
    } catch {
      notify.error(ptBR.inventory.media.deleteError);
    } finally {
      setBusy(false);
    }
  }

  async function persistOrder(
    mediaIds: string[],
    movedId: string,
    position: number,
  ) {
    setError(null);
    setBusy(true);
    try {
      const result = await reorderProductMediaAction({
        productId,
        variantId:
          selectedGroup?.key === 'general'
            ? null
            : (selectedGroup?.key ?? null),
        mediaIds,
      });
      if (!result.ok) {
        notify.error(result.error);
      } else {
        notify.success(ptBR.inventory.media.moved);
        setAnnouncement(`Foto movida para a posição ${position}`);
        router.refresh();
        requestAnimationFrame(() => handleRefs.current.get(movedId)?.focus());
      }
    } catch {
      notify.error(ptBR.inventory.media.moveError);
    } finally {
      setBusy(false);
      setDraggedPhotoId(null);
    }
  }

  async function reorderMedia(targetId: string) {
    if (
      busy ||
      !selectedGroup ||
      !draggedPhotoId ||
      draggedPhotoId === targetId
    ) {
      setDraggedPhotoId(null);
      return;
    }

    const mediaIds = selectedGroup.items.map((item) => item.id);
    const fromIndex = mediaIds.indexOf(draggedPhotoId);
    const toIndex = mediaIds.indexOf(targetId);

    if (fromIndex < 0 || toIndex < 0) {
      setDraggedPhotoId(null);
      return;
    }

    mediaIds.splice(fromIndex, 1);
    mediaIds.splice(toIndex, 0, draggedPhotoId);
    await persistOrder(mediaIds, draggedPhotoId, toIndex + 1);
  }

  async function reorderMediaTo(itemId: string, targetIndex: number) {
    if (busy || !selectedGroup) return;
    const mediaIds = selectedGroup.items.map((item) => item.id);
    const fromIndex = mediaIds.indexOf(itemId);
    if (fromIndex < 0 || targetIndex < 0 || targetIndex >= mediaIds.length)
      return;
    mediaIds.splice(fromIndex, 1);
    mediaIds.splice(targetIndex, 0, itemId);
    if (fromIndex === targetIndex) return;
    await persistOrder(mediaIds, itemId, targetIndex + 1);
  }

  return (
    <section className="space-y-4 rounded-card border border-fio bg-branco p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-section-title text-marinho">
          {ptBR.inventory.media.photosTitle}
        </h2>
        {visibleGroups.length > 0 ? (
          <div
            aria-label={ptBR.inventory.media.selectColor}
            className="flex flex-wrap gap-2"
            role="group"
          >
            {visibleGroups.map((group) => (
              <Chip
                key={group.key}
                disabled={busy}
                onSelectedChange={() => setSelectedKey(group.key)}
                selected={selectedGroup?.key === group.key}
              >
                {group.label}
              </Chip>
            ))}
          </div>
        ) : null}
      </div>

      {loadError ? (
        <p
          aria-live="polite"
          className="rounded-control bg-alerta/8 px-3 py-2 text-sm text-alerta"
        >
          {ptBR.inventory.media.loadError}
        </p>
      ) : null}
      {error ? (
        <p
          aria-live="polite"
          className="rounded-control bg-alerta/8 px-3 py-2 text-sm text-alerta"
        >
          {error}
        </p>
      ) : null}
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {editable && selectedGroup ? (
        <div className="space-y-2">
          <Input
            ref={fileInputRef}
            accept="image/jpeg,image/png"
            aria-label={ptBR.inventory.media.addPhotos}
            className="sr-only"
            disabled={busy}
            multiple
            onChange={(event) => {
              const files = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = '';
              void uploadFiles(files);
            }}
            type="file"
          />
          <button
            className={`flex min-h-16 w-full items-center justify-center gap-3 rounded-control border border-dashed px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-60 ${
              dragOver
                ? 'border-marinho bg-faixa/45'
                : 'border-texto2 bg-fundo hover:border-marinho hover:bg-faixa/45'
            }`}
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            onDragEnter={(event) => {
              event.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={(event) => {
              event.preventDefault();
              setDragOver(false);
            }}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              setDragOver(false);
              void uploadFiles(Array.from(event.dataTransfer.files));
            }}
            type="button"
          >
            <Upload
              aria-hidden="true"
              className="shrink-0 text-marinho"
              size={20}
              strokeWidth={2}
            />
            <span className="min-w-0 space-y-0.5 text-left">
              <span className="block text-size-label font-semibold text-marinho">
                {selectedGroup.key === 'general'
                  ? ptBR.inventory.media.uploadGeneralDropzone.replace(
                      '{model}',
                      productModel,
                    )
                  : ptBR.inventory.media.uploadDropzone
                      .replace('{model}', productModel)
                      .replace('{color}', selectedGroup.label)}
              </span>
              <span className="block text-meta">
                {ptBR.inventory.media.uploadMeta}
              </span>
              {progress ? (
                <span aria-live="polite" className="block text-meta">
                  {ptBR.inventory.media.uploading
                    .replace('{current}', String(progress.current))
                    .replace('{total}', String(progress.total))}
                </span>
              ) : null}
            </span>
          </button>
        </div>
      ) : visibleGroups.length === 0 ? (
        <p className="text-sm text-texto2">
          {ptBR.inventory.colors.noVariants}
        </p>
      ) : null}

      {selectedGroup?.items.length ? (
        <div className="space-y-3">
          <div className="grid grid-media-gallery gap-3">
            {selectedGroup.items.map((item, index) => (
              <div
                key={item.id}
                className={`group relative aspect-media-card overflow-hidden rounded-control border border-fio bg-fundo ${
                  draggedPhotoId === item.id ? 'opacity-50' : ''
                }`}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  void reorderMedia(item.id);
                }}
              >
                {item.kind === 'video' ? (
                  <div className="flex h-full w-full items-center justify-center bg-fundo">
                    <Play
                      aria-hidden="true"
                      className="text-texto2"
                      size={20}
                    />
                  </div>
                ) : item.signedUrl && !unavailablePhotoIds.has(item.id) ? (
                  <Image
                    alt={`${ptBR.inventory.media.thumbnailAlt} ${selectedGroup.label} ${index + 1}`}
                    className="h-full w-full object-cover"
                    fill
                    onError={() =>
                      setUnavailablePhotoIds((current) =>
                        new Set(current).add(item.id),
                      )
                    }
                    sizes="120px"
                    src={item.signedUrl}
                    unoptimized
                  />
                ) : (
                  <ImageIcon
                    aria-hidden="true"
                    className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-texto2"
                    size={24}
                    strokeWidth={2}
                  />
                )}
                {editable ? (
                  <Button
                    ref={(element) => {
                      if (element) handleRefs.current.set(item.id, element);
                      else handleRefs.current.delete(item.id);
                    }}
                    aria-label={ptBR.inventory.media.dragPhoto
                      .replace('{position}', String(index + 1))
                      .replace('{total}', String(selectedGroup.items.length))}
                    className="absolute right-1 top-1 size-8 cursor-grab bg-branco/70 p-0 text-texto2 hover:bg-branco hover:text-marinho active:cursor-grabbing"
                    draggable
                    onDragEnd={() => setDraggedPhotoId(null)}
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData('text/plain', item.id);
                      setDraggedPhotoId(item.id);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Home') {
                        event.preventDefault();
                        void reorderMediaTo(item.id, 0);
                      } else if (event.key === 'ArrowLeft') {
                        event.preventDefault();
                        void reorderMediaTo(item.id, index - 1);
                      } else if (event.key === 'ArrowRight') {
                        event.preventDefault();
                        void reorderMediaTo(item.id, index + 1);
                      }
                    }}
                    iconOnly={GripVertical}
                    type="button"
                    variant="ghost"
                  />
                ) : null}
                {index === 0 ? (
                  <Tag className="absolute left-1 top-1 bg-marinho text-branco">
                    {ptBR.inventory.media.principal}
                  </Tag>
                ) : null}
                {editable ? (
                  <Button
                    aria-label={ptBR.inventory.media.deletePhoto.replace(
                      '{position}',
                      String(index + 1),
                    )}
                    className="absolute bottom-1 right-1 size-8 p-0 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                    disabled={busy}
                    onClick={() => void deleteMedia(item.id)}
                    iconOnly={X}
                    type="button"
                    variant="destructive"
                  />
                ) : null}
              </div>
            ))}
          </div>
          <p className="text-meta">{ptBR.inventory.media.reorderHint}</p>
        </div>
      ) : selectedGroup ? (
        <p className="text-sm text-texto2">{ptBR.inventory.media.noPhotos}</p>
      ) : null}
    </section>
  );
}
