import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const workerPackage = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
) as {
  dependencies: Record<string, string>;
};
const lockfile = readFileSync(
  new URL('../../../pnpm-lock.yaml', import.meta.url),
  'utf8',
);
const workerImporter = lockfile
  .split(/^  apps\/worker:\s*$/m)[1]
  ?.split(/^  [^\s]/m)[0];

describe('dependency pins', () => {
  it('pins Baileys to an exact version that matches the worker lockfile', () => {
    const declaredVersion =
      workerPackage.dependencies['@whiskeysockets/baileys'];
    const lockEntry = workerImporter?.match(
      /^ {6}'@whiskeysockets\/baileys':\r?\n {8}specifier: ([^\r\n]+)\r?\n {8}version: ([^\s(]+)/m,
    );

    expect(declaredVersion).toMatch(/^\d+\.\d+\.\d+$/);
    expect(lockEntry).not.toBeUndefined();
    expect(lockEntry?.[1]).toBe(declaredVersion);
    expect(lockEntry?.[2]).toBe(declaredVersion);
  });
});
