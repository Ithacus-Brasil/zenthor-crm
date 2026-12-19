'use client';

import { useEffect, useId, useRef, useState, useTransition } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { MoreHorizontal, Plus, Tags } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Tag as TagPill } from '@/components/ui/tag';
import {
  addTagAction,
  deleteTagAction,
  updateTagAction,
} from '@/app/(app)/ajustes/pipeline-actions';
import type { FormActionState } from '@/lib/forms';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';
import tagPalette from '@/lib/tags/tag-palette.json';

type TagRecord = {
  id: string;
  name: string;
  color: string;
};

function textColorClass(color: string | null) {
  if (!color) return 'text-marinho';

  const channels = color
    .slice(1)
    .match(/.{2}/g)
    ?.map((channel) => {
      const value = parseInt(channel, 16) / 255;
      return value <= 0.04045
        ? value / 12.92
        : ((value + 0.055) / 1.055) ** 2.4;
    });

  if (!channels || channels.length !== 3) return 'text-marinho';
  const [red, green, blue] = channels;
  const luminance = 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
  return luminance < 0.42 ? 'text-branco' : 'text-marinho';
}

function getActionError(result: FormActionState, fallback: string) {
  const fieldError = Object.values(result?.fieldErrors ?? {})
    .flat()
    .find(Boolean);
  return result?.error ?? fieldError ?? fallback;
}

function ColorRadioGroup({
  onChange,
  selectedColor,
}: {
  onChange: (color: string) => void;
  selectedColor: string | null;
}) {
  const swatchRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const normalizedSelectedColor = selectedColor?.toUpperCase();
  const selectedIndex = tagPalette.findIndex(
    ({ value }) => value.toUpperCase() === normalizedSelectedColor,
  );

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const direction =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? -1
          : 0;
    if (!direction) return;

    event.preventDefault();
    const focusedIndex = swatchRefs.current.findIndex(
      (swatch) => swatch === document.activeElement,
    );
    const currentIndex =
      focusedIndex >= 0 ? focusedIndex : Math.max(selectedIndex, 0);
    const nextIndex =
      (currentIndex + direction + tagPalette.length) % tagPalette.length;
    const nextColor = tagPalette[nextIndex];
    if (nextColor) {
      onChange(nextColor.value);
      swatchRefs.current[nextIndex]?.focus();
    }
  }

  return (
    <div
      aria-label={ptBR.settings.tags.color}
      className="flex items-center gap-2"
      onKeyDown={onKeyDown}
      role="radiogroup"
    >
      {tagPalette.map((color, index) => (
        <button
          aria-checked={
            selectedColor?.toUpperCase() === color.value.toUpperCase()
          }
          aria-label={color.name}
          className={`size-6 shrink-0 rounded-full border border-fio focus-visible:outline-none focus-visible:shadow-focus ${
            selectedColor === color.value
              ? 'ring-2 ring-marinho ring-offset-2 ring-offset-branco'
              : ''
          }`}
          key={color.value}
          onClick={() => onChange(color.value)}
          ref={(node) => {
            swatchRefs.current[index] = node;
          }}
          role="radio"
          style={{ backgroundColor: color.value }}
          tabIndex={
            selectedIndex >= 0
              ? selectedIndex === index
                ? 0
                : -1
              : index === 0
                ? 0
                : -1
          }
          type="button"
        />
      ))}
    </div>
  );
}

function TagEditor({
  errorMessage,
  initialColor,
  initialName,
  keepOpenOnComplete = false,
  onCancel,
  onComplete,
  onSubmit,
  submitLabel,
  successMessage,
}: {
  errorMessage: string;
  initialColor: string | null;
  initialName: string;
  keepOpenOnComplete?: boolean;
  onCancel: () => void;
  onComplete?: () => void;
  onSubmit: (formData: FormData) => Promise<FormActionState>;
  submitLabel: string;
  successMessage: string;
}) {
  const router = useRouter();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [name, setName] = useState(initialName);
  const [selectedColor, setSelectedColor] = useState(initialColor);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  function onFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim() || !selectedColor || pending) return;

    const formData = new FormData();
    formData.set('name', name.trim());
    formData.set('color', selectedColor);
    startTransition(async () => {
      try {
        const result = await onSubmit(formData);
        const actionError = result?.error
          ? result.error
          : result?.fieldErrors
            ? getActionError(result, errorMessage)
            : null;
        if (actionError) {
          notify.error(actionError);
          return;
        }

        notify.success(successMessage);
        if (keepOpenOnComplete) {
          setName('');
          setSelectedColor(tagPalette[0]?.value ?? null);
          inputRef.current?.focus();
        } else {
          onComplete?.();
        }
        router.refresh();
      } catch {
        notify.error(errorMessage);
      }
    });
  }

  return (
    <form className="space-y-3 px-6 py-3" onSubmit={onFormSubmit}>
      <div className="flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-1">
          <label className="sr-only" htmlFor={inputId}>
            {ptBR.settings.tags.name}
          </label>
          <Input
            disabled={pending}
            id={inputId}
            maxLength={80}
            onChange={(event) => setName(event.currentTarget.value)}
            ref={inputRef}
            required
            value={name}
          />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <span className="text-caption">{ptBR.settings.tags.color}</span>
          <ColorRadioGroup
            onChange={setSelectedColor}
            selectedColor={selectedColor}
          />
        </div>
        <TagPill
          className={textColorClass(selectedColor)}
          data-testid="tag-preview"
          style={selectedColor ? { backgroundColor: selectedColor } : undefined}
        >
          {name.trim() || ptBR.settings.tags.preview}
        </TagPill>
      </div>
      <div className="flex justify-end gap-2">
        <Button
          disabled={pending || !name.trim() || !selectedColor}
          size="sm"
          type="submit"
        >
          {submitLabel}
        </Button>
        <Button
          disabled={pending}
          onClick={onCancel}
          size="sm"
          type="button"
          variant="ghost"
        >
          {ptBR.settings.listActions.cancel}
        </Button>
      </div>
    </form>
  );
}

function TagRow({
  editable,
  onEdit,
  tag,
}: {
  editable: boolean;
  onEdit: () => void;
  tag: TagRecord;
}) {
  const router = useRouter();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function deleteTag() {
    startTransition(async () => {
      const result = await deleteTagAction(tag.id, null, new FormData());
      if (result?.error) {
        notify.error(result.error);
        return;
      }

      setDeleteOpen(false);
      notify.success(ptBR.settings.tags.deleted);
      router.refresh();
    });
  }

  return (
    <>
      <li className="flex min-h-13 items-center justify-between gap-3 px-6 py-1">
        <TagPill
          className={textColorClass(tag.color)}
          style={{ backgroundColor: tag.color }}
        >
          {tag.name}
        </TagPill>
        {editable ? (
          <DropdownMenu
            label={ptBR.settings.listActions.actionsFor(tag.name)}
            trigger={<MoreHorizontal aria-hidden="true" size={16} />}
            triggerRef={triggerRef}
          >
            <DropdownMenuItem onClick={onEdit}>
              {ptBR.settings.tags.edit}
            </DropdownMenuItem>
            <DropdownMenuItem destructive onClick={() => setDeleteOpen(true)}>
              {ptBR.settings.listActions.delete}
            </DropdownMenuItem>
          </DropdownMenu>
        ) : null}
      </li>
      {editable ? (
        <Modal
          confirmDisabled={pending}
          confirmLabel={ptBR.settings.listActions.delete}
          confirmVariant="destructive-solid"
          onConfirm={deleteTag}
          onOpenChange={setDeleteOpen}
          open={deleteOpen}
          returnFocusRef={triggerRef}
          subtitle={`${tag.name} será excluída.`}
          title={ptBR.settings.tags.deleteTitle}
        >
          <p className="text-body text-marinho">
            {ptBR.settings.tags.deleteConfirm}
          </p>
        </Modal>
      ) : null}
    </>
  );
}

export function TagsForm({
  editable = true,
  tags,
}: {
  editable?: boolean;
  tags: TagRecord[];
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  function initialColor(color: string) {
    const normalizedColor = color.toUpperCase();
    return (
      tagPalette.find((item) => item.value.toUpperCase() === normalizedColor)
        ?.value ?? null
    );
  }

  const empty = tags.length === 0 && !adding;

  return (
    <Card>
      {empty ? (
        <EmptyState
          action={
            editable ? (
              <Button
                iconLeft={Plus}
                onClick={() => setAdding(true)}
                type="button"
              >
                {ptBR.settings.tags.add}
              </Button>
            ) : undefined
          }
          description={ptBR.settings.tags.noTagsDescription}
          icon={Tags}
          title={ptBR.settings.tags.noTags}
        />
      ) : (
        <ul className="divide-y divide-fio">
          {tags.map((tag) =>
            editingId === tag.id ? (
              <li key={tag.id}>
                <TagEditor
                  errorMessage={ptBR.settings.tags.saveError}
                  initialColor={initialColor(tag.color)}
                  initialName={tag.name}
                  onCancel={() => setEditingId(null)}
                  onComplete={() => setEditingId(null)}
                  onSubmit={(formData) =>
                    updateTagAction(tag.id, null, formData)
                  }
                  submitLabel={ptBR.settings.tags.save}
                  successMessage={ptBR.settings.tags.saved}
                />
              </li>
            ) : (
              <TagRow
                editable={editable}
                key={tag.id}
                onEdit={() => setEditingId(tag.id)}
                tag={tag}
              />
            ),
          )}
        </ul>
      )}
      {editable && !empty ? (
        <div className={tags.length > 0 ? 'border-t border-fio' : undefined}>
          {adding ? (
            <TagEditor
              errorMessage={ptBR.settings.tags.addError}
              initialColor={tagPalette[0]?.value ?? null}
              initialName=""
              keepOpenOnComplete
              onCancel={() => setAdding(false)}
              onSubmit={(formData) => addTagAction(null, formData)}
              submitLabel={ptBR.settings.listActions.add}
              successMessage={ptBR.settings.tags.added}
            />
          ) : (
            <div className="px-6 py-2">
              <Button
                iconLeft={Plus}
                onClick={() => setAdding(true)}
                size="sm"
                type="button"
                variant="ghost"
              >
                {ptBR.settings.tags.add}
              </Button>
            </div>
          )}
        </div>
      ) : null}
    </Card>
  );
}
