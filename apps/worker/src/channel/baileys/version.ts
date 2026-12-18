export type BaileysVersion = [number, number, number];

export type BaileysVersionSource = 'override' | 'latest' | 'bundled';

export type BaileysVersionResolution = {
  version: BaileysVersion;
  source: BaileysVersionSource;
};

export function parseBaileysVersion(value: string): BaileysVersion | null {
  const parts = value.split('.');
  if (parts.length !== 3 || parts.some((part) => !/^\d+$/.test(part))) {
    return null;
  }

  const version = parts.map(Number);
  if (version.some((part) => !Number.isSafeInteger(part) || part < 0)) {
    return null;
  }

  return version as BaileysVersion;
}

export async function resolveBaileysVersion(options: {
  override?: string;
  fetchLatest: (timeoutMs: number) => Promise<BaileysVersion>;
  bundled: BaileysVersion;
  timeoutMs?: number;
}): Promise<BaileysVersionResolution> {
  if (options.override !== undefined) {
    const version = parseBaileysVersion(options.override);
    if (!version) {
      throw new Error('WA_VERSION must use the format major.minor.patch.');
    }
    return { version, source: 'override' };
  }

  const timeoutMs = options.timeoutMs ?? 5000;
  let timeout: NodeJS.Timeout | undefined;
  try {
    const version = await Promise.race([
      options.fetchLatest(timeoutMs),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () => reject(new Error('Baileys version lookup timed out.')),
          timeoutMs,
        );
      }),
    ]);
    return { version, source: 'latest' };
  } catch {
    return { version: [...options.bundled], source: 'bundled' };
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}
