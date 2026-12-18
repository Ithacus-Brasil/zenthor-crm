import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [
        'text-page-title',
        'text-page-subtitle',
        'text-section-title',
        'text-section-subtitle',
        'text-body',
        'text-label',
        'text-nav',
        'text-caption',
        'text-meta',
        'text-kpi',
        'text-card-title',
        'text-card-label',
        'text-card-body',
        'text-notice-title',
        'text-notice-body',
        'text-size-caption',
        'text-size-label',
        'text-size-body',
        'text-size-card-subtitle',
        'text-size-section-title',
        'text-size-emphasis',
        'text-size-title-small',
        'text-size-metric',
        'text-size-page-title',
        'text-size-sidebar-avatar',
        'text-size-button-small',
        'text-size-kpi',
        'text-size-card-title',
        'text-size-notice-body',
      ],
    },
  },
});

export function chunk<T>(items: T[], size: number): T[][] {
  if (!Number.isInteger(size) || size < 1) {
    throw new RangeError('Chunk size must be a positive integer');
  }

  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

export async function queryInBatches<TId, TData>(
  ids: TId[],
  query: (ids: TId[]) => PromiseLike<{ data: TData[] | null; error: unknown }>,
): Promise<TData[]> {
  const results = await Promise.all(
    chunk(ids, 100).map((batch) => query(batch)),
  );
  const failed = results.find(({ error }) => error);
  if (failed) throw failed.error;
  return results.flatMap(({ data }) => data ?? []);
}

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
