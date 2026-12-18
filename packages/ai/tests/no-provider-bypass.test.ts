import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

async function typescriptFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) return typescriptFiles(path);
      return entry.isFile() &&
        (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx'))
        ? [path]
        : [];
    }),
  );
  return nested.flat();
}

describe('GuardedLlm call boundary', () => {
  it('keeps direct provider chat and transcription calls inside guarded-llm', async () => {
    const packageDirectory = resolve(
      dirname(fileURLToPath(import.meta.url)),
      '..',
      '..',
      '..',
    );
    const sourceDirectories = [
      join(packageDirectory, 'packages', 'ai', 'src'),
      ...(
        await readdir(join(packageDirectory, 'apps'), {
          withFileTypes: true,
        })
      )
        .filter((entry) => entry.isDirectory())
        .map((entry) => join(packageDirectory, 'apps', entry.name, 'src'))
        .filter((directory) => directory),
    ];
    const files = (
      await Promise.all(
        sourceDirectories.map(async (directory) => {
          try {
            return await typescriptFiles(directory);
          } catch {
            return [];
          }
        }),
      )
    ).flat();
    const violations: string[] = [];

    for (const file of files) {
      if (file.endsWith('/guarded-llm.ts')) continue;
      const source = await readFile(file, 'utf8');
      if (
        /\b[A-Z_a-z$][\w$]*provider\.(?:chat|transcribe)\s*\(/i.test(source)
      ) {
        violations.push(file);
      }
    }

    expect(violations).toEqual([]);
  });
});
