import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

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
