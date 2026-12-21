'use client';

import { Check, Image as ImageIcon, X } from 'lucide-react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { loadConversationGalleryAction } from '@/app/(app)/conversas/gallery-actions';
import { setAutomationMessageImagesAction } from '@/app/(app)/ajustes/automation-messages-actions';
import { loadConversationSavedFilesAction } from '@/app/(app)/estoque/saved-files-actions';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { SavedFilePickerItem } from '@/lib/inventory/saved-files';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';

export type AutomationMessageImageCode =
  'M5' | 'M7' | 'M8' | 'M9' | 'M10' | 'M11';

export type AutomationMessageImageKind = 'product_media' | 'saved_file';

export type AutomationImage = {
  id: string;
  kind: AutomationMessageImageKind;
  label: string;
  signedUrl: string | null;
};

type AutomationImageSelection = {
  id: string;
  kind: AutomationMessageImageKind;
};

type GalleryProducts = Awaited<
  ReturnType<typeof loadConversationGalleryAction>
>;

function selectionKey(item: AutomationImageSelection) {
  return `${item.kind}:${item.id}`;
}

function Thumbnail({
  alt,
  className,
  src,
}: {
  alt: string;
  className: string;
  src: string | null;
}) {
  return src ? (
    <Image
      alt={alt}
      className={className}
      height={128}
      src={src}
      unoptimized
      width={128}
    />
  ) : (
    <span
      aria-hidden="true"
      className={`${className} flex items-center justify-center bg-faixa text-marinho`}
    >
      <ImageIcon aria-hidden="true" size={22} />
    </span>
  );
}

export function AutomationImagesField({
  canEdit,
  code,
  images: initialImages,
}: {
  canEdit: boolean;
  code: AutomationMessageImageCode;
  images: readonly AutomationImage[];
}) {
  const router = useRouter();
  const [images, setImages] = useState<AutomationImage[]>([...initialImages]);
  const [open, setOpen] = useState(false);
  const [gallery, setGallery] = useState<GalleryProducts>([]);
  const [savedFiles, setSavedFiles] = useState<SavedFilePickerItem[]>([]);
  const [selected, setSelected] = useState<AutomationImageSelection[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const remainingSlots = Math.max(0, 5 - images.length);

  useEffect(() => {
    setImages([...initialImages]);
  }, [initialImages]);

  useEffect(() => {
    if (!open) return;
    let current = true;
    setLoading(true);
    setLoadError(false);
    setSelected([]);
    void Promise.all([
      loadConversationGalleryAction(),
      loadConversationSavedFilesAction(),
    ])
      .then(([galleryItems, savedFileItems]) => {
        if (!current) return;
        setGallery(galleryItems);
        setSavedFiles(savedFileItems);
      })
      .catch(() => {
        if (current) setLoadError(true);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [open]);

  const imageFiles = useMemo(
    () =>
      savedFiles.filter(
        (file) => file.kind === 'file' && file.mime?.startsWith('image/'),
      ),
    [savedFiles],
  );

  function imageForSelection(
    selection: AutomationImageSelection,
  ): AutomationImage | null {
    if (selection.kind === 'product_media') {
      for (const product of gallery) {
        const media = product.media.find((item) => item.id === selection.id);
        if (media) {
          return {
            id: media.id,
            kind: selection.kind,
            label:
              [product.brand, product.model, product.version]
                .filter(Boolean)
                .join(' ') || ptBR.settings.automations.images.productImage,
            signedUrl: media.signedUrl,
          };
        }
      }
      return null;
    }

    const file = imageFiles.find((item) => item.id === selection.id);
    return file
      ? {
          id: file.id,
          kind: selection.kind,
          label: file.title,
          signedUrl: file.signed_url,
        }
      : null;
  }

  async function saveImages(nextImages: AutomationImage[]) {
    const previousImages = images;
    setImages(nextImages);
    setSaving(true);
    try {
      const result = await setAutomationMessageImagesAction(
        code,
        nextImages.map(({ id, kind }) => ({ id, kind })),
      );
      if (!result || result.error) {
        setImages(previousImages);
        notify.error(
          result?.error ?? ptBR.settings.automations.images.saveError,
        );
        return false;
      }
      notify.success(ptBR.settings.automations.images.saved);
      router.refresh();
      return true;
    } catch {
      setImages(previousImages);
      notify.error(ptBR.settings.automations.images.saveError);
      return false;
    } finally {
      setSaving(false);
    }
  }

  function toggleSelection(selection: AutomationImageSelection) {
    const key = selectionKey(selection);
    setSelected((current) => {
      if (current.some((item) => selectionKey(item) === key)) {
        return current.filter((item) => selectionKey(item) !== key);
      }
      if (current.length >= remainingSlots) return current;
      return [...current, selection];
    });
  }

  async function addSelectedImages() {
    const attachedKeys = new Set(
      images.map((image) => selectionKey({ id: image.id, kind: image.kind })),
    );
    const additions = selected.flatMap((selection) => {
      if (attachedKeys.has(selectionKey(selection))) return [];
      const image = imageForSelection(selection);
      return image ? [image] : [];
    });
    if (additions.length === 0) return;
    const saved = await saveImages([...images, ...additions]);
    if (saved) {
      setSelected([]);
      setOpen(false);
    }
  }

  const helper =
    code === 'M5'
      ? ptBR.settings.automations.images.m5Helper
      : ptBR.settings.automations.images.suggestedHelper;

  return (
    <div className="space-y-2 rounded-card border border-fio bg-branco p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <p className="text-size-label font-semibold text-marinho">
            {ptBR.settings.automations.images.label}
          </p>
          <p className="text-size-caption text-texto2">{helper}</p>
        </div>
        <Button
          disabled={!canEdit || remainingSlots === 0 || saving}
          onClick={() => setOpen(true)}
          type="button"
          variant="secondary"
        >
          {ptBR.settings.automations.images.add}
        </Button>
      </div>

      {images.length === 0 ? (
        <p className="text-size-label text-texto2">
          {ptBR.settings.automations.images.empty}
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {images.map((image) => (
            <div
              className="relative"
              key={selectionKey({ id: image.id, kind: image.kind })}
            >
              <Thumbnail
                alt={image.label}
                className="size-16 rounded-control object-cover"
                src={image.signedUrl}
              />
              <button
                aria-label={ptBR.conversations.message.removeImage}
                className="absolute -right-1 -top-1 inline-flex size-7 items-center justify-center rounded-control bg-marinho text-branco hover:bg-faixa hover:text-marinho disabled:cursor-not-allowed disabled:opacity-50"
                disabled={!canEdit || saving}
                onClick={() => {
                  const key = selectionKey({
                    id: image.id,
                    kind: image.kind,
                  });
                  void saveImages(
                    images.filter(
                      (item) =>
                        selectionKey({ id: item.id, kind: item.kind }) !== key,
                    ),
                  );
                }}
                type="button"
              >
                <X aria-hidden="true" size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {ptBR.settings.automations.images.dialogTitle}
            </DialogTitle>
            <DialogDescription>
              {ptBR.settings.automations.images.dialogDescription}
            </DialogDescription>
          </DialogHeader>

          <div aria-live="polite" className="space-y-4">
            {loading ? (
              <p className="text-size-label text-texto2">
                {ptBR.settings.automations.images.loading}
              </p>
            ) : loadError ? (
              <p className="text-size-label text-alerta" role="alert">
                {ptBR.settings.automations.images.loadError}
              </p>
            ) : (
              <>
                {gallery.some((product) =>
                  product.media.some((media) => media.kind === 'image'),
                ) ? (
                  <section className="space-y-2">
                    <h3 className="text-size-label font-semibold text-marinho">
                      {ptBR.settings.automations.images.productPhotos}
                    </h3>
                    <div className="space-y-3">
                      {gallery.map((product) => {
                        const productImages = product.media.filter(
                          (media) => media.kind === 'image',
                        );
                        if (productImages.length === 0) return null;
                        const productLabel = [
                          product.brand,
                          product.model,
                          product.version,
                        ]
                          .filter(Boolean)
                          .join(' ');
                        return (
                          <div className="space-y-1.5" key={product.id}>
                            <p className="text-size-caption font-medium text-marinho">
                              {productLabel}
                            </p>
                            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                              {productImages.map((media, index) => {
                                const selection = {
                                  id: media.id,
                                  kind: 'product_media' as const,
                                };
                                const isAttached = images.some(
                                  (item) =>
                                    selectionKey({
                                      id: item.id,
                                      kind: item.kind,
                                    }) === selectionKey(selection),
                                );
                                const isSelected =
                                  selected.some(
                                    (item) =>
                                      selectionKey(item) ===
                                      selectionKey(selection),
                                  ) || isAttached;
                                return (
                                  <button
                                    aria-label={`${productLabel} · ${ptBR.settings.automations.images.productImage} ${index + 1}`}
                                    aria-pressed={isSelected}
                                    className="relative rounded-control border border-fio bg-branco p-1 text-left disabled:cursor-not-allowed disabled:opacity-50"
                                    disabled={
                                      isAttached ||
                                      (!isSelected &&
                                        selected.length >= remainingSlots)
                                    }
                                    key={media.id}
                                    onClick={() => toggleSelection(selection)}
                                    type="button"
                                  >
                                    <Thumbnail
                                      alt={`${productLabel}`}
                                      className="size-16 rounded-control object-cover sm:size-20"
                                      src={media.signedUrl}
                                    />
                                    {isSelected ? (
                                      <span
                                        aria-hidden="true"
                                        className="absolute right-1 top-1 flex size-6 items-center justify-center rounded-control bg-marinho text-branco"
                                      >
                                        <Check aria-hidden="true" size={14} />
                                      </span>
                                    ) : null}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ) : null}

                {imageFiles.length > 0 ? (
                  <section className="space-y-2">
                    <h3 className="text-size-label font-semibold text-marinho">
                      {ptBR.settings.automations.images.savedFiles}
                    </h3>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {imageFiles.map((file) => {
                        const selection = {
                          id: file.id,
                          kind: 'saved_file' as const,
                        };
                        const isAttached = images.some(
                          (item) =>
                            selectionKey({ id: item.id, kind: item.kind }) ===
                            selectionKey(selection),
                        );
                        const isSelected =
                          selected.some(
                            (item) =>
                              selectionKey(item) === selectionKey(selection),
                          ) || isAttached;
                        return (
                          <button
                            aria-label={file.title}
                            aria-pressed={isSelected}
                            className="relative rounded-control border border-fio bg-branco p-1 text-left disabled:cursor-not-allowed disabled:opacity-50"
                            disabled={
                              isAttached ||
                              (!isSelected && selected.length >= remainingSlots)
                            }
                            key={file.id}
                            onClick={() => toggleSelection(selection)}
                            type="button"
                          >
                            <Thumbnail
                              alt={file.title}
                              className="size-16 rounded-control object-cover sm:size-20"
                              src={file.signed_url}
                            />
                            <span className="block truncate px-1 py-1 text-size-caption text-marinho">
                              {file.title}
                            </span>
                            {isSelected ? (
                              <span
                                aria-hidden="true"
                                className="absolute right-1 top-1 flex size-6 items-center justify-center rounded-control bg-marinho text-branco"
                              >
                                <Check aria-hidden="true" size={14} />
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                ) : null}

                {gallery.length === 0 && imageFiles.length === 0 ? (
                  <p className="text-size-label text-texto2">
                    {ptBR.settings.automations.images.noImagesAvailable}
                  </p>
                ) : null}
              </>
            )}
          </div>

          <DialogFooter>
            <Button
              disabled={saving}
              onClick={() => setOpen(false)}
              type="button"
              variant="secondary"
            >
              {ptBR.conversations.message.cancel}
            </Button>
            <Button
              disabled={saving || selected.length === 0}
              onClick={() => void addSelectedImages()}
              type="button"
            >
              {ptBR.settings.automations.images.addSelected}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
