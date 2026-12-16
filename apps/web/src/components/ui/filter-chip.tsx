import { X } from 'lucide-react';

type FilterChipProps = {
  label: string;
  onRemove?: () => void;
  removeLabel?: string;
};

export function FilterChip({ label, onRemove, removeLabel }: FilterChipProps) {
  return (
    <div className="inline-flex h-8 max-w-full min-w-0 items-center gap-1 rounded-full border border-fio bg-branco pl-2 text-caption text-marinho">
      <span className="min-w-0 truncate">{label}</span>
      {onRemove ? (
        <button
          aria-label={removeLabel ?? label}
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-full hover:bg-fundo focus-visible:outline-none focus-visible:shadow-focus"
          onClick={onRemove}
          type="button"
        >
          <X aria-hidden="true" size={14} />
        </button>
      ) : null}
    </div>
  );
}
