import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

type AvatarSize = 26 | 36 | 40 | 48 | 52 | 60 | 64;

const sizeClasses: Record<AvatarSize, string> = {
  26: 'size-avatar-xs text-size-caption',
  36: 'size-9 text-size-caption',
  40: 'size-10 text-size-caption',
  48: 'size-12 text-sm',
  52: 'size-avatar-lg text-sm',
  60: 'size-avatar-xl text-base',
  64: 'size-16 text-base',
};

function initialsFromName(name: string) {
  const words = name.trim().split(/\s+/u).filter(Boolean);

  if (words.length === 0) return '';

  if (words.length === 1) {
    return Array.from(words[0] ?? '')
      .slice(0, 2)
      .join('')
      .toUpperCase();
  }

  return words
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? '')
    .join('')
    .toUpperCase();
}

type AvatarProps = Omit<ComponentProps<'span'>, 'children'> & {
  name: string;
  size?: AvatarSize;
  tone?: 'default' | 'sidebar';
};

const toneClasses = {
  default: 'bg-faixa text-marinho',
  sidebar: 'bg-branco/16 text-branco sidebar-avatar',
} as const;

function Avatar({
  className,
  name,
  size = 36,
  tone = 'default',
  ...props
}: AvatarProps) {
  const sizeClass =
    tone === 'sidebar' && size === 36 ? 'size-9' : sizeClasses[size];

  return (
    <span
      aria-label={name}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold',
        sizeClass,
        toneClasses[tone],
        className,
      )}
      data-slot="avatar"
      role="img"
      title={name}
      {...props}
    >
      {initialsFromName(name)}
    </span>
  );
}

export { Avatar };
