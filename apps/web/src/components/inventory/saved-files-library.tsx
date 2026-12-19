'use client';

import {
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Info,
  MapPin,
  MoreVertical,
  SearchX,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, FormEvent } from 'react';
import {
  createSavedFileDownloadUrlAction,
  createSavedLocationAction,
  deleteSavedFileAction,
  registerSavedFileAction,
  setSavedFileAiCanSendAction,
  updateSavedFileAction,
} from '@/app/(app)/estoque/saved-files-actions';
import { InventoryHeader } from '@/components/inventory/inventory-header';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Toggle } from '@/components/ui/toggle';
import { uploadConversationMedia } from '@/lib/conversations/media-upload';
import { createClient } from '@/lib/supabase/client';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';
import {
  SAVED_FILE_MAX_BYTES,
  filterSavedFilesByCategory,
  formatSavedFileSize,
  isAllowedSavedFileMime,
  parseMapsLink,
  parseSavedCoordinate,
  savedFileExtension,
  savedFileIconKind,
  savedFileTypeLabel,
  savedFileUploadDefaults,
  countSavedFileCategories,
} from '@/lib/inventory/saved-files';
import type {
  SavedFileCategory,
  SavedFileCategoryFilter,
} from '@/lib/inventory/saved-files';
import type { SavedFileLibraryItem } from '@/lib/inventory/saved-files-server';

type ProductOption = {
  id: string;
  label: string;
};

type SavedFilesLibraryProps = {
  initialFiles: SavedFileLibraryItem[];
  products: ProductOption[];
  canManage: boolean;
  storeName: string;
  storeAddress: string;
  selectedCategory: SavedFileCategoryFilter;
};

type UploadEntry = {
  id: string;
  file: File;
  title: string;
  titleError: string | null;
  category: Exclude<SavedFileCategory, 'location'>;
  productId: string;
  aiCanSend: boolean;
  progress: number;
  error: string | null;
  done: boolean;
};

const categoryFilters: {
  value: SavedFileCategoryFilter;
  label: string;
}[] = [
  { value: 'all', label: ptBR.inventory.savedFiles.categoryAll },
  {
    value: 'catalog',
    label: ptBR.inventory.savedFiles.categoryCatalog,
  },
  {
    value: 'spec_sheet',
    label: ptBR.inventory.savedFiles.categorySpecSheet,
  },
  { value: 'video', label: ptBR.inventory.savedFiles.categoryVideo },
  {
    value: 'location',
    label: ptBR.inventory.savedFiles.categoryLocation,
  },
  { value: 'other', label: ptBR.inventory.savedFiles.categoryOther },
];

function FileTypeIcon({
  item,
  className,
}: {
  item: Pick<SavedFileLibraryItem, 'kind' | 'mime'>;
  className?: string;
}) {
  const kind = savedFileIconKind({
    kind: item.kind,
    mime: item.mime,
  });
  if (kind === 'location')
    return <MapPin aria-hidden="true" className={className} size={16} />;
  if (kind === 'video')
    return <Video aria-hidden="true" className={className} size={16} />;
  if (kind === 'image')
    return <ImageIcon aria-hidden="true" className={className} size={16} />;
  return <FileText aria-hidden="true" className={className} size={16} />;
}

function mapLink(latitude: number, longitude: number) {
  return `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
}

export function SavedFilesLibrary({
  initialFiles,
  products,
  canManage,
  storeName,
  storeAddress,
  selectedCategory,
}: SavedFilesLibraryProps) {
  const router = useRouter();
  const [files, setFiles] = useState(initialFiles);
  const [activeCategory, setActiveCategory] =
    useState<SavedFileCategoryFilter>(selectedCategory);
  const [menuFileId, setMenuFileId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'upload' | 'edit' | 'delete' | null>(
    null,
  );
  const [selectedFile, setSelectedFile] = useState<SavedFileLibraryItem | null>(
    null,
  );
  const [pendingFileId, setPendingFileId] = useState<string | null>(null);

  useEffect(() => setFiles(initialFiles), [initialFiles]);
  useEffect(() => setActiveCategory(selectedCategory), [selectedCategory]);

  const counts = countSavedFileCategories(files);
  const visibleFiles = filterSavedFilesByCategory(files, activeCategory);

  function chooseCategory(category: SavedFileCategoryFilter) {
    setActiveCategory(category);
    const href =
      category === 'all'
        ? '/estoque/arquivos'
        : `/estoque/arquivos?categoria=${encodeURIComponent(category)}`;
    router.push(href, { scroll: false });
  }

  async function downloadFile(file: SavedFileLibraryItem) {
    try {
      const result = await createSavedFileDownloadUrlAction(file.id);
      setMenuFileId(null);
      if (!result.ok) {
        notify.error(result.error);
        return;
      }
      window.location.assign(result.url);
    } catch {
      notify.error(ptBR.inventory.savedFiles.downloadError);
    }
  }

  async function updateAiFlag(file: SavedFileLibraryItem, checked: boolean) {
    setPendingFileId(file.id);
    setFiles((current) =>
      current.map((item) =>
        item.id === file.id ? { ...item, aiCanSend: checked } : item,
      ),
    );
    try {
      const result = await setSavedFileAiCanSendAction({
        id: file.id,
        aiCanSend: checked,
      });
      if (!result.ok) {
        setFiles((current) =>
          current.map((item) =>
            item.id === file.id ? { ...item, aiCanSend: file.aiCanSend } : item,
          ),
        );
        notify.error(result.error);
        return;
      }
      notify.success(ptBR.inventory.savedFiles.aiPermissionUpdated);
    } catch {
      setFiles((current) =>
        current.map((item) =>
          item.id === file.id ? { ...item, aiCanSend: file.aiCanSend } : item,
        ),
      );
      notify.error(ptBR.inventory.savedFiles.updateError);
    } finally {
      setPendingFileId(null);
    }
  }

  function openEdit(file: SavedFileLibraryItem) {
    setSelectedFile(file);
    setDialog('edit');
    setMenuFileId(null);
  }

  function openDelete(file: SavedFileLibraryItem) {
    setSelectedFile(file);
    setDialog('delete');
    setMenuFileId(null);
  }

  async function submitEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedFile) return;
    const formData = new FormData(event.currentTarget);
    try {
      const result = await updateSavedFileAction({
        id: selectedFile.id,
        title: formData.get('title'),
        category: formData.get('category'),
        productId:
          formData.get('productId') === 'all'
            ? null
            : formData.get('productId'),
        aiCanSend: formData.get('aiCanSend') === 'on',
      });
      if (!result.ok) {
        notify.error(result.error);
        return;
      }
      notify.success(ptBR.inventory.savedFiles.saved);
      setDialog(null);
      setSelectedFile(null);
      router.refresh();
    } catch {
      notify.error(ptBR.inventory.savedFiles.updateError);
    }
  }

  async function confirmDelete() {
    if (!selectedFile) return;
    setPendingFileId(selectedFile.id);
    try {
      const result = await deleteSavedFileAction(selectedFile.id);
      if (!result.ok) {
        notify.error(result.error);
        return;
      }
      notify.success(ptBR.inventory.savedFiles.deletedSuccessfully);
      setFiles((current) =>
        current.filter((file) => file.id !== selectedFile.id),
      );
      setDialog(null);
      setSelectedFile(null);
    } catch {
      notify.error(ptBR.inventory.savedFiles.deleteError);
    } finally {
      setPendingFileId(null);
    }
  }

  function closeDialog(open: boolean) {
    if (open) return;
    setDialog(null);
    setSelectedFile(null);
  }

  return (
    <div className="w-full">
      <InventoryHeader
        actions={
          canManage ? (
            <Button onClick={() => setDialog('upload')}>
              {ptBR.inventory.savedFiles.upload}
            </Button>
          ) : null
        }
        activeTab="files"
      />

      <div className="space-y-4">
        <div
          aria-label={ptBR.inventory.savedFiles.categoryFilter}
          className="flex flex-wrap gap-2"
          role="group"
        >
          {categoryFilters.map(({ value, label }) => {
            const selected = activeCategory === value;

            return (
              <Chip
                className="gap-1.5"
                key={value}
                onClick={() => chooseCategory(value)}
                selected={selected}
              >
                {label}
                <span
                  className={
                    selected
                      ? 'font-normal text-faixa'
                      : 'font-normal text-texto2'
                  }
                >
                  {counts[value]}
                </span>
              </Chip>
            );
          })}
        </div>

        {files.length === 0 ? (
          <div className="rounded-card border border-fio bg-branco">
            <EmptyState
              action={
                canManage ? (
                  <Button onClick={() => setDialog('upload')}>
                    {ptBR.inventory.savedFiles.upload}
                  </Button>
                ) : undefined
              }
              description={ptBR.inventory.savedFiles.emptyDescription}
              icon={FolderOpen}
              title={ptBR.inventory.savedFiles.emptyTitle}
            />
          </div>
        ) : visibleFiles.length === 0 ? (
          <div className="rounded-card border border-fio bg-branco">
            <EmptyState
              action={
                <Button
                  onClick={() => chooseCategory('all')}
                  variant="secondary"
                >
                  {ptBR.inventory.savedFiles.showAll}
                </Button>
              }
              description={ptBR.inventory.savedFiles.emptyCategoryDescription}
              icon={SearchX}
              title={ptBR.inventory.savedFiles.emptyCategoryTitle}
            />
          </div>
        ) : (
          <Table containerClassName="overflow-x-auto">
            <TableHeader className="[&_tr]:h-9">
              <TableRow>
                <TableHead className="h-9 w-84 pl-4">
                  {ptBR.inventory.savedFiles.columnName}
                </TableHead>
                <TableHead className="h-9 w-28">
                  {ptBR.inventory.savedFiles.columnType}
                </TableHead>
                <TableHead className="h-9 w-28">
                  {ptBR.inventory.savedFiles.columnModel}
                </TableHead>
                <TableHead className="h-9 w-24">
                  {ptBR.inventory.savedFiles.columnSize}
                </TableHead>
                <TableHead className="h-9 w-30">
                  {ptBR.inventory.savedFiles.columnSender}
                </TableHead>
                <TableHead className="h-9 w-28">
                  {ptBR.inventory.savedFiles.columnAi}
                </TableHead>
                <TableHead className="h-9">
                  {ptBR.inventory.savedFiles.columnSends}
                </TableHead>
                <TableHead className="h-9 w-14 pr-4">
                  <span className="sr-only">
                    {ptBR.inventory.savedFiles.actionsColumn}
                  </span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleFiles.map((file) => (
                <TableRow className="h-11" key={file.id}>
                  <TableCell className="min-w-52 py-1.5 pl-4">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex h-6 w-7 shrink-0 items-center justify-center rounded-tag bg-fundo text-marinho">
                        <FileTypeIcon item={file} />
                      </span>
                      <span className="font-semibold">{file.title}</span>
                    </div>
                  </TableCell>
                  <TableCell className="py-1.5">
                    {savedFileTypeLabel(file)}
                  </TableCell>
                  <TableCell className="py-1.5">
                    {file.kind === 'location'
                      ? ptBR.inventory.savedFiles.locationModel
                      : (file.productLabel ??
                        ptBR.inventory.savedFiles.allModels)}
                  </TableCell>
                  <TableCell className="py-1.5">
                    {file.kind === 'file'
                      ? formatSavedFileSize(file.sizeBytes)
                      : '—'}
                  </TableCell>
                  <TableCell className="py-1.5">
                    {file.creatorFirstName ?? '—'}
                  </TableCell>
                  <TableCell className="py-1.5">
                    <Toggle
                      aria-label={`${ptBR.inventory.savedFiles.aiCanSend}: ${file.title}`}
                      checked={file.aiCanSend}
                      disabled={!canManage || pendingFileId === file.id}
                      onCheckedChange={(checked) => {
                        void updateAiFlag(file, checked);
                      }}
                    />
                  </TableCell>
                  <TableCell className="py-1.5">{file.monthlySends}</TableCell>
                  <TableCell className="py-1.5 pr-4">
                    <div className="relative flex justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        iconOnly={MoreVertical}
                        aria-label={ptBR.inventory.savedFiles.fileActions.replace(
                          '{title}',
                          file.title,
                        )}
                        aria-expanded={menuFileId === file.id}
                        onClick={() =>
                          setMenuFileId((current) =>
                            current === file.id ? null : file.id,
                          )
                        }
                      />
                      {menuFileId === file.id ? (
                        <div
                          role="menu"
                          className="absolute right-0 top-9 z-20 min-w-40 rounded-control border border-fio bg-branco p-1 shadow-floating"
                        >
                          {file.kind === 'location' && file.location ? (
                            <a
                              role="menuitem"
                              className="block rounded-control px-3 py-2 text-left text-sm hover:bg-fundo"
                              href={mapLink(
                                file.location.latitude,
                                file.location.longitude,
                              )}
                              target="_blank"
                              rel="noreferrer"
                              onClick={() => setMenuFileId(null)}
                            >
                              {ptBR.inventory.savedFiles.openMap}
                            </a>
                          ) : (
                            <button
                              type="button"
                              role="menuitem"
                              className="block w-full rounded-control px-3 py-2 text-left text-sm hover:bg-fundo"
                              onClick={() => void downloadFile(file)}
                            >
                              {ptBR.inventory.savedFiles.download}
                            </button>
                          )}
                          {canManage ? (
                            <>
                              <button
                                type="button"
                                role="menuitem"
                                className="block w-full rounded-control px-3 py-2 text-left text-sm hover:bg-fundo"
                                onClick={() => openEdit(file)}
                              >
                                {ptBR.inventory.savedFiles.edit}
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                className="block w-full rounded-control px-3 py-2 text-left text-sm text-alerta hover:bg-alerta/8"
                                onClick={() => openDelete(file)}
                              >
                                {ptBR.inventory.savedFiles.delete}
                              </button>
                            </>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        <p className="flex max-w-225 gap-2 text-meta">
          <Info aria-hidden="true" className="mt-px shrink-0" size={14} />
          <span>{ptBR.inventory.savedFiles.footer}</span>
        </p>
      </div>

      {canManage ? (
        <>
          <SavedFileUploadDialog
            open={dialog === 'upload'}
            onOpenChange={closeDialog}
            products={products}
            storeName={storeName}
            storeAddress={storeAddress}
            onSaved={() => router.refresh()}
          />

          <Dialog open={dialog === 'edit'} onOpenChange={closeDialog}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{ptBR.inventory.savedFiles.edit}</DialogTitle>
                <DialogDescription>{selectedFile?.title}</DialogDescription>
              </DialogHeader>
              {selectedFile ? (
                <form className="space-y-4" onSubmit={submitEdit}>
                  <label className="block space-y-1.5 text-sm">
                    <span>{ptBR.inventory.savedFiles.fileTitle}</span>
                    <Input
                      name="title"
                      maxLength={120}
                      required
                      defaultValue={selectedFile.title}
                    />
                  </label>
                  <label className="block space-y-1.5 text-sm">
                    <span>{ptBR.inventory.savedFiles.category}</span>
                    <Select
                      name="category"
                      defaultValue={selectedFile.category}
                      disabled={selectedFile.kind === 'location'}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {categoryFilters
                          .filter(
                            ({ value }) =>
                              value !== 'all' && value !== 'location',
                          )
                          .map(({ value, label }) => (
                            <SelectItem key={value} value={value}>
                              {label}
                            </SelectItem>
                          ))}
                        {selectedFile.kind === 'location' ? (
                          <SelectItem value="location">
                            {ptBR.inventory.savedFiles.categoryLocation}
                          </SelectItem>
                        ) : null}
                      </SelectContent>
                    </Select>
                    {selectedFile.kind === 'location' ? (
                      <input name="category" type="hidden" value="location" />
                    ) : null}
                  </label>
                  {selectedFile.kind === 'file' ? (
                    <label className="block space-y-1.5 text-sm">
                      <span>{ptBR.inventory.savedFiles.model}</span>
                      <Select
                        name="productId"
                        defaultValue={selectedFile.productId ?? 'all'}
                      >
                        <SelectTrigger>
                          <SelectValue
                            placeholder={ptBR.inventory.savedFiles.allModels}
                          />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">
                            {ptBR.inventory.savedFiles.allModels}
                          </SelectItem>
                          {products.map((product) => (
                            <SelectItem key={product.id} value={product.id}>
                              {product.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </label>
                  ) : null}
                  <label className="flex items-center gap-3 text-sm">
                    <Toggle
                      name="aiCanSend"
                      defaultChecked={selectedFile.aiCanSend}
                    />
                    {ptBR.inventory.savedFiles.aiCanSend}
                  </label>
                  <DialogFooter>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => closeDialog(false)}
                    >
                      {ptBR.inventory.savedFiles.cancel}
                    </Button>
                    <Button type="submit">
                      {ptBR.inventory.savedFiles.save}
                    </Button>
                  </DialogFooter>
                </form>
              ) : null}
            </DialogContent>
          </Dialog>

          <Dialog open={dialog === 'delete'} onOpenChange={closeDialog}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{ptBR.inventory.savedFiles.delete}</DialogTitle>
                <DialogDescription>
                  {ptBR.inventory.savedFiles.confirmDelete}
                  {selectedFile ? ` ${selectedFile.title}` : ''}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => closeDialog(false)}
                  disabled={pendingFileId !== null}
                >
                  {ptBR.inventory.savedFiles.cancel}
                </Button>
                <Button
                  type="button"
                  variant="destructive-solid"
                  disabled={pendingFileId !== null}
                  onClick={() => void confirmDelete()}
                >
                  {ptBR.inventory.savedFiles.delete}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      ) : null}
    </div>
  );
}

function SavedFileUploadDialog({
  open,
  onOpenChange,
  products,
  storeName,
  storeAddress,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: ProductOption[];
  storeName: string;
  storeAddress: string;
  onSaved: () => void;
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<'files' | 'location'>('files');
  const [entries, setEntries] = useState<UploadEntry[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locationTitle, setLocationTitle] = useState('');
  const [locationName, setLocationName] = useState('');
  const [locationAddress, setLocationAddress] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [mapsLinkValue, setMapsLinkValue] = useState('');

  function reset() {
    setMode('files');
    setEntries([]);
    setError(null);
    setLocationTitle('');
    setLocationName('');
    setLocationAddress('');
    setLatitude('');
    setLongitude('');
    setMapsLinkValue('');
  }

  function onDialogOpenChange(nextOpen: boolean) {
    if (isSaving) return;
    if (!nextOpen) reset();
    onOpenChange(nextOpen);
  }

  function addFileList(selected: readonly File[]) {
    const valid: UploadEntry[] = [];
    let firstError: string | null = null;
    for (const file of selected) {
      if (!isAllowedSavedFileMime(file.type)) {
        firstError ??= `${file.name}: ${ptBR.inventory.savedFiles.uploadTypeError}`;
        continue;
      }
      if (file.size > SAVED_FILE_MAX_BYTES) {
        firstError ??= `${file.name}: ${ptBR.inventory.savedFiles.uploadSizeError}`;
        continue;
      }
      const defaults = savedFileUploadDefaults(file);
      valid.push({
        id: crypto.randomUUID(),
        file,
        title: defaults.title,
        titleError: null,
        category: defaults.category,
        productId: '',
        aiCanSend: false,
        progress: 0,
        error: null,
        done: false,
      });
    }
    if (valid.length > 0) {
      setEntries((current) => [...current, ...valid]);
    }
    setError(firstError);
  }

  function addFiles(event: ChangeEvent<HTMLInputElement>) {
    addFileList(Array.from(event.currentTarget.files ?? []));
    event.currentTarget.value = '';
  }

  function dropFiles(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (isSaving) return;
    addFileList(Array.from(event.dataTransfer.files));
  }

  function updateEntry(id: string, patch: Partial<UploadEntry>) {
    setEntries((current) =>
      current.map((entry) =>
        entry.id === id ? { ...entry, ...patch } : entry,
      ),
    );
  }

  async function uploadFiles(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (entries.length === 0) {
      setError(ptBR.inventory.savedFiles.uploadError);
      return;
    }
    const invalidTitleIds = new Set(
      entries
        .filter((entry) => {
          const titleLength = entry.title.trim().length;
          return titleLength < 1 || titleLength > 120;
        })
        .map(({ id }) => id),
    );
    if (invalidTitleIds.size > 0) {
      setEntries((current) =>
        current.map((entry) => ({
          ...entry,
          titleError: invalidTitleIds.has(entry.id)
            ? ptBR.inventory.savedFiles.titleRequired
            : null,
        })),
      );
      setError(null);
      return;
    }
    setEntries((current) =>
      current.map((entry) => ({ ...entry, titleError: null })),
    );
    setError(null);
    setIsSaving(true);
    let successCount = 0;
    let failureCount = 0;
    const successfulIds = new Set<string>();
    const supabase = createClient();
    let accessToken: string | null;
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      accessToken = session?.access_token ?? null;
    } catch {
      notify.error(ptBR.inventory.savedFiles.uploadError);
      setIsSaving(false);
      return;
    }
    if (!accessToken) {
      notify.error(ptBR.inventory.savedFiles.uploadError);
      setIsSaving(false);
      return;
    }

    for (const entry of entries) {
      try {
        const extension = savedFileExtension(entry.file.type, entry.file.name);
        if (!extension)
          throw new Error(ptBR.inventory.savedFiles.uploadTypeError);
        const id = crypto.randomUUID();
        const storagePath = `${id}.${extension}`;
        const controller = new AbortController();
        await uploadConversationMedia(
          entry.file,
          storagePath,
          accessToken,
          controller.signal,
          (progress) => updateEntry(entry.id, { progress }),
          { bucket: 'files' },
        );
        const result = await registerSavedFileAction({
          id,
          title: entry.title,
          category: entry.category,
          productId: entry.productId || null,
          aiCanSend: entry.aiCanSend,
          fileName: entry.file.name,
          mime: entry.file.type,
          sizeBytes: entry.file.size,
          storagePath,
        });
        if (!result.ok) throw new Error(result.error);
        successCount += 1;
        successfulIds.add(entry.id);
        updateEntry(entry.id, { done: true, progress: 100, error: null });
      } catch {
        failureCount += 1;
        updateEntry(entry.id, {
          error: ptBR.inventory.savedFiles.uploadError,
        });
      }
    }

    setIsSaving(false);
    if (successCount > 0) {
      onSaved();
      const remaining = entries.filter((entry) => !successfulIds.has(entry.id));
      if (remaining.length === 0) {
        reset();
        onOpenChange(false);
      } else {
        setEntries((current) => current.filter((entry) => !entry.done));
      }
      router.refresh();
    }
    if (failureCount > 0) {
      notify.error(
        failureCount === entries.length
          ? ptBR.inventory.savedFiles.uploadError
          : ptBR.inventory.savedFiles.partialUpload,
      );
    } else if (successCount > 0) {
      notify.success(ptBR.inventory.savedFiles.uploaded);
    }
  }

  async function saveLocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedLatitude = parseSavedCoordinate(latitude);
    const parsedLongitude = parseSavedCoordinate(longitude);
    if (parsedLatitude === null || parsedLongitude === null) {
      setError(ptBR.inventory.savedFiles.locationCoordinatesError);
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      const result = await createSavedLocationAction({
        title: locationTitle,
        name: locationName,
        address: locationAddress,
        latitude: parsedLatitude,
        longitude: parsedLongitude,
      });
      if (!result.ok) {
        notify.error(result.error);
        return;
      }
      notify.success(ptBR.inventory.savedFiles.locationCreated);
      onSaved();
      reset();
      onOpenChange(false);
      router.refresh();
    } catch {
      notify.error(ptBR.inventory.savedFiles.saveError);
    } finally {
      setIsSaving(false);
    }
  }

  function applyMapsLink(value: string) {
    setMapsLinkValue(value);
    const coordinates = parseMapsLink(value);
    if (coordinates) {
      setLatitude(String(coordinates.latitude));
      setLongitude(String(coordinates.longitude));
    }
  }

  return (
    <Dialog open={open} onOpenChange={onDialogOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{ptBR.inventory.savedFiles.uploadTitle}</DialogTitle>
          <DialogDescription>
            {ptBR.inventory.savedFiles.dropFiles}
          </DialogDescription>
        </DialogHeader>

        <SegmentedControl
          aria-label={ptBR.inventory.savedFiles.uploadMode}
          onValueChange={(nextMode) => {
            setMode(nextMode);
            if (nextMode === 'location') setError(null);
          }}
          options={[
            {
              value: 'files',
              label: ptBR.inventory.savedFiles.uploadTitle,
            },
            {
              value: 'location',
              label: ptBR.inventory.savedFiles.addLocation,
            },
          ]}
          value={mode}
        />

        {mode === 'files' ? (
          <form className="space-y-4" noValidate onSubmit={uploadFiles}>
            <input
              ref={fileInputRef}
              aria-label={ptBR.inventory.savedFiles.uploadTitle}
              className="sr-only"
              type="file"
              accept="application/pdf,text/plain,.txt,image/jpeg,image/png,image/webp,video/mp4,video/3gpp,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              multiple
              onChange={addFiles}
            />
            <Button
              type="button"
              className="flex min-h-16 w-full items-center justify-center gap-3 rounded-control border border-dashed border-texto2 bg-fundo px-4 py-3 text-left text-body font-normal text-marinho transition-colors hover:border-marinho hover:bg-faixa/45"
              onClick={() => fileInputRef.current?.click()}
              disabled={isSaving}
              onDragOver={(event) => event.preventDefault()}
              onDrop={dropFiles}
              variant="secondary"
            >
              <Upload aria-hidden="true" size={16} />
              {ptBR.inventory.savedFiles.dropFiles}
            </Button>
            {entries.length > 0 ? (
              <div className="max-h-file-list space-y-3 overflow-y-auto">
                {entries.map((entry) => (
                  <div
                    key={entry.id}
                    className="grid gap-3 rounded-card border border-fio p-3 md:grid-cols-saved-file-form"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-marinho">
                        {entry.file.name}
                      </p>
                      <p className="text-size-caption text-texto2">
                        {formatSavedFileSize(entry.file.size)}
                      </p>
                    </div>
                    <label className="space-y-1 text-size-caption">
                      <span>{ptBR.inventory.savedFiles.fileTitle}</span>
                      <Input
                        value={entry.title}
                        maxLength={120}
                        required
                        aria-invalid={entry.titleError ? true : undefined}
                        disabled={isSaving || entry.done}
                        onChange={(event) =>
                          updateEntry(entry.id, {
                            title: event.target.value,
                            titleError: null,
                          })
                        }
                      />
                      {entry.titleError ? (
                        <p
                          role="alert"
                          className="text-size-caption text-alerta"
                        >
                          {entry.titleError}
                        </p>
                      ) : null}
                    </label>
                    <label className="space-y-1 text-size-caption">
                      <span>{ptBR.inventory.savedFiles.category}</span>
                      <Select
                        value={entry.category}
                        disabled={isSaving || entry.done}
                        onValueChange={(category) =>
                          updateEntry(entry.id, {
                            category: category as UploadEntry['category'],
                          })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {categoryFilters
                            .filter(
                              ({ value }) =>
                                value !== 'all' && value !== 'location',
                            )
                            .map(({ value, label }) => (
                              <SelectItem key={value} value={value}>
                                {label}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </label>
                    <div className="flex items-center justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        iconOnly={X}
                        aria-label={`${ptBR.inventory.savedFiles.remove} ${entry.file.name}`}
                        disabled={isSaving || entry.done}
                        onClick={() =>
                          setEntries((current) =>
                            current.filter((item) => item.id !== entry.id),
                          )
                        }
                      />
                    </div>
                    <label className="flex items-center gap-2 text-sm">
                      <Toggle
                        checked={entry.aiCanSend}
                        disabled={isSaving || entry.done}
                        onCheckedChange={(checked) =>
                          updateEntry(entry.id, { aiCanSend: checked })
                        }
                      />
                      {ptBR.inventory.savedFiles.aiCanSend}
                    </label>
                    <label className="space-y-1 text-size-caption">
                      <span>{ptBR.inventory.savedFiles.model}</span>
                      <Select
                        value={entry.productId || 'all'}
                        disabled={isSaving || entry.done}
                        onValueChange={(productId) =>
                          updateEntry(entry.id, {
                            productId: productId === 'all' ? '' : productId,
                          })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue
                            placeholder={ptBR.inventory.savedFiles.allModels}
                          />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">
                            {ptBR.inventory.savedFiles.allModels}
                          </SelectItem>
                          {products.map((product) => (
                            <SelectItem key={product.id} value={product.id}>
                              {product.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </label>
                    <div className="self-center text-size-caption text-texto2">
                      {entry.done
                        ? '100%'
                        : entry.progress > 0
                          ? `${ptBR.inventory.savedFiles.uploadProgress} ${entry.progress}%`
                          : entry.error}
                    </div>
                    <progress
                      aria-label={`${entry.file.name}: ${ptBR.inventory.savedFiles.uploadProgress}`}
                      className="h-2 w-full accent-marinho md:col-span-4"
                      max={100}
                      value={entry.progress}
                    />
                    {entry.error ? (
                      <p
                        role="alert"
                        className="text-size-caption text-alerta md:col-span-4"
                      >
                        {entry.error}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
            {error ? (
              <p role="alert" className="text-sm text-alerta">
                {error}
              </p>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                disabled={isSaving}
                onClick={() => onDialogOpenChange(false)}
              >
                {ptBR.inventory.savedFiles.cancel}
              </Button>
              <Button type="submit" disabled={isSaving || entries.length === 0}>
                {isSaving
                  ? ptBR.inventory.savedFiles.uploadProgress
                  : ptBR.inventory.savedFiles.save}
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <form className="space-y-4" onSubmit={saveLocation}>
            <label className="block space-y-1.5 text-sm">
              <span>{ptBR.inventory.savedFiles.fileTitle}</span>
              <Input
                value={locationTitle}
                maxLength={120}
                required
                onChange={(event) => setLocationTitle(event.target.value)}
              />
            </label>
            <label className="block space-y-1.5 text-sm">
              <span>{ptBR.inventory.savedFiles.locationName}</span>
              <Input
                value={locationName}
                onChange={(event) => setLocationName(event.target.value)}
              />
            </label>
            <label className="block space-y-1.5 text-sm">
              <span>{ptBR.inventory.savedFiles.address}</span>
              <Input
                value={locationAddress}
                onChange={(event) => setLocationAddress(event.target.value)}
              />
            </label>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setLocationName(storeName);
                setLocationAddress(storeAddress);
              }}
            >
              {ptBR.inventory.savedFiles.useStoreData}
            </Button>
            <label className="block space-y-1.5 text-sm">
              <span>{ptBR.inventory.savedFiles.mapsLink}</span>
              <Input
                value={mapsLinkValue}
                onChange={(event) => applyMapsLink(event.target.value)}
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1.5 text-sm">
                <span>{ptBR.inventory.savedFiles.latitude}</span>
                <Input
                  inputMode="decimal"
                  value={latitude}
                  onChange={(event) => setLatitude(event.target.value)}
                  required
                />
              </label>
              <label className="block space-y-1.5 text-sm">
                <span>{ptBR.inventory.savedFiles.longitude}</span>
                <Input
                  inputMode="decimal"
                  value={longitude}
                  onChange={(event) => setLongitude(event.target.value)}
                  required
                />
              </label>
            </div>
            {error ? (
              <p role="alert" className="text-sm text-alerta">
                {error}
              </p>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                disabled={isSaving}
                onClick={() => onDialogOpenChange(false)}
              >
                {ptBR.inventory.savedFiles.cancel}
              </Button>
              <Button type="submit" disabled={isSaving}>
                {ptBR.inventory.savedFiles.save}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
