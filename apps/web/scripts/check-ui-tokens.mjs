import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanSource } from './ui-token-guard.mjs';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const appDirectory = path.resolve(scriptDirectory, '..');
const sourceDirectory = path.join(appDirectory, 'src');

async function sourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(
    entries.map((entry) => {
      const filePath = path.join(directory, entry.name);
      return entry.isDirectory()
        ? sourceFiles(filePath)
        : /\.(?:ts|tsx)$/.test(entry.name)
          ? [filePath]
          : [];
    }),
  );

  return files.flat().sort();
}

async function main() {
  if (process.argv.length > 2) {
    throw new Error('Usage: node scripts/check-ui-tokens.mjs');
  }

  const files = await sourceFiles(sourceDirectory);
  const totals = { arbitrary: 0, banned: 0, hex: 0 };
  const violations = [];

  for (const filePath of files) {
    const relativePath = path
      .relative(appDirectory, filePath)
      .split(path.sep)
      .join('/');
    const matches = scanSource(await readFile(filePath, 'utf8'), relativePath);

    for (const kind of Object.keys(totals)) {
      totals[kind] += matches[kind].length;
      for (const item of matches[kind]) {
        violations.push(`${relativePath}:${item.line}:${item.match} (${kind})`);
      }
    }
  }

  if (violations.length > 0) {
    for (const violation of violations) {
      console.error(violation);
    }
    throw new Error(
      `UI token guard failed: ${totals.hex} hex utilities, ${totals.arbitrary} arbitrary utilities, ${totals.banned} banned text colors.`,
    );
  }

  console.log(
    `UI token guard passed: ${totals.hex} hex utilities, ${totals.arbitrary} arbitrary utilities, ${files.length} source files scanned.`,
  );
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
