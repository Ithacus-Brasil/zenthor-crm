'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  deleteProductMediaAction,
  moveProductMediaAction,
  registerProductMediaAction,
} from '@/app/(app)/estoque/media-actions';
import { ptBR } from '@/lib/i18n/pt-BR';
import {
  buildMediaPath,
  isAllowedMediaMime,
  maxBytesFor,
  type MediaGroup,
} from '@/lib/inventory/media';
import { createClient } from '@/lib/supabase/client';

type UploadProgress = {
  groupKey: string;
  current: number;
  total: number;
};

export function InventoryGallery({
  editable,
  groups,
  productId,
}: {
  editable: boolean;
  groups: MediaGroup[];
  productId: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function uploadFiles(files: File[], group: MediaGroup) {
    if (files.length === 0 || busy) {
      return;
    }

    setError(null);

    if (files.some((file) => !isAllowedMediaMime(file.type))) {
      setError(ptBR.inventory.media.invalidType);
      return;
    }

    const oversizedFile = files.find(
      (file) => file.size > maxBytesFor(file.type),
    );

    if (oversizedFile) {
      setError(
        oversizedFile.type.startsWith('video/')
          ? ptBR.inventory.media.videoTooLarge
          : ptBR.inventory.media.imageTooLarge,
      );
      return;
    }

    const supabase = createClient();
    const variantId = group.key === 'general' ? null : group.key;
    let changed = false;
    setBusy(true);

    try {
      for (const [index, file] of files.entries()) {
        setProgress({
          groupKey: group.key,
          current: index + 1,
          total: files.length,
        });

        const storagePath = buildMediaPath(productId, file);
        const { error: uploadError } = await supabase.storage
          .from('inventory')
          .upload(storagePath, file, { contentType: file.type });

        if (uploadError) {
          setError(ptBR.inventory.media.uploadError);
          break;
        }

        const result = await registerProductMediaAction({
          productId,
          variantId,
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

          setError(result.error || ptBR.inventory.media.registerError);
          break;
        }

        changed = true;
      }
    } catch {
      setError(ptBR.inventory.media.uploadError);
    } finally {
      setProgress(null);
      setBusy(false);

      if (changed) {
        router.refresh();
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
        setError(result.error);
      } else {
        router.refresh();
      }
    } catch {
      setError(ptBR.inventory.media.deleteError);
    } finally {
      setBusy(false);
    }
  }

  async function moveMedia(id: string, direction: 'left' | 'right') {
    if (busy) {
      return;
    }

    setError(null);
    setBusy(true);

    try {
      const result = await moveProductMediaAction(id, direction);

      if (!result.ok) {
        setError(result.error);
      } else {
        router.refresh();
      }
    } catch {
      setError(ptBR.inventory.media.moveError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-5">
      <h2 className="text-xl font-semibold text-neutral-950">
        {ptBR.inventory.media.title}
      </h2>
      {error ? (
        <p aria-live="polite" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
      {groups.map((group) => (
        <section
          key={group.key}
          aria-labelledby={`media-group-${group.key}`}
          className="space-y-4 rounded-xl border border-neutral-200 bg-white p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3
              className="text-lg font-semibold text-neutral-950"
              id={`media-group-${group.key}`}
            >
              {group.label}
            </h3>
            {editable ? (
              <div className="flex items-center gap-3">
                <Label
                  className="cursor-pointer rounded-md border border-neutral-300 px-3 py-2 text-sm font-medium hover:bg-neutral-100"
                  htmlFor={`media-upload-${productId}-${group.key}`}
                >
                  {ptBR.inventory.media.addPhotos}
                </Label>
                <Input
                  accept={ptBR.inventory.media.accept}
                  className="sr-only"
                  disabled={busy}
                  id={`media-upload-${productId}-${group.key}`}
                  multiple
                  onChange={(event) => {
                    const files = Array.from(event.currentTarget.files ?? []);
                    event.currentTarget.value = '';
                    void uploadFiles(files, group);
                  }}
                  type="file"
                />
                {progress?.groupKey === group.key ? (
                  <span aria-live="polite" className="text-sm text-neutral-600">
                    {ptBR.inventory.media.uploading
                      .replace('{current}', String(progress.current))
                      .replace('{total}', String(progress.total))}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
          {group.items.length === 0 ? (
            <p className="text-sm text-neutral-600">
              {ptBR.inventory.media.noPhotos}
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {group.items.map((item, index) => (
                <div
                  key={item.id}
                  className="overflow-hidden rounded-lg border border-neutral-200"
                >
                  {item.kind === 'image' ? (
                    <Image
                      alt={`${ptBR.inventory.media.thumbnailAlt} ${group.label}`}
                      className="aspect-[4/3] h-auto w-full object-cover"
                      height={360}
                      src={item.signedUrl}
                      unoptimized
                      width={480}
                    />
                  ) : (
                    <video
                      aria-label={`${ptBR.inventory.media.thumbnailAlt} ${group.label}`}
                      className="aspect-[4/3] w-full bg-neutral-100 object-cover"
                      controls
                      preload="metadata"
                      src={item.signedUrl}
                    />
                  )}
                  {editable ? (
                    <div className="flex items-center justify-between gap-1 p-2">
                      <Button
                        aria-label={ptBR.inventory.media.moveLeft}
                        disabled={busy || index === 0}
                        onClick={() => void moveMedia(item.id, 'left')}
                        size="icon"
                        type="button"
                        variant="ghost"
                      >
                        ←
                      </Button>
                      <Button
                        aria-label={ptBR.inventory.media.moveRight}
                        disabled={busy || index === group.items.length - 1}
                        onClick={() => void moveMedia(item.id, 'right')}
                        size="icon"
                        type="button"
                        variant="ghost"
                      >
                        →
                      </Button>
                      <Button
                        disabled={busy}
                        onClick={() => void deleteMedia(item.id)}
                        type="button"
                        variant="destructive"
                      >
                        {ptBR.inventory.media.delete}
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </section>
      ))}
    </section>
  );
}
