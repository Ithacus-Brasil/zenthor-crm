import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  compareCounts,
  scanSource,
  updateBaseline,
} from './ui-token-guard.mjs';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const appDirectory = path.resolve(scriptDirectory, '..');
const sourceDirectory = path.join(appDirectory, 'src');
const baselinePath = path.join(appDirectory, 'ui-tokens-baseline.json');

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

function isIncludedFile(filePath) {
  const relativePath = path
    .relative(sourceDirectory, filePath)
    .split(path.sep)
    .join('/');

  return (
    !/\.test\.[^.]+$/.test(relativePath) &&
    !relativePath.startsWith('components/dev/')
  );
}

function countsFor(matches) {
  return {
    arbitrary: matches.arbitrary.length,
    hex: matches.hex.length,
  };
}

function summarize(fileCounts) {
  return Object.values(fileCounts).reduce(
    (summary, counts) => ({
      arbitrary: summary.arbitrary + counts.arbitrary,
      files: summary.files + 1,
      hex: summary.hex + counts.hex,
    }),
    { arbitrary: 0, files: 0, hex: 0 },
  );
}

function printViolations(violations, scans) {
  for (const violation of violations) {
    const matches = scans.get(violation.file)?.[violation.kind] ?? [];
    for (const item of matches.slice(violation.allowed)) {
      console.error(`${violation.file}:${item.line}:${item.match}`);
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.some((argument) => argument !== '--update') || args.length > 1) {
    throw new Error('Usage: node scripts/check-ui-tokens.mjs [--update]');
  }
  const update = args.includes('--update');
  const files = await sourceFiles(sourceDirectory);
  const counts = {};
  const scans = new Map();

  for (const filePath of files) {
    const relativePath = path
      .relative(appDirectory, filePath)
      .split(path.sep)
      .join('/');
    const matches = scanSource(await readFile(filePath, 'utf8'), relativePath);
    if (matches.banned.length > 0) {
      for (const item of matches.banned) {
        console.error(`${relativePath}:${item.line}:${item.match}`);
      }
      throw new Error(
        'UI token guard: text-verde is banned; use text-marinho with a green dot or indicator.',
      );
    }
    if (!isIncludedFile(filePath)) continue;

    scans.set(relativePath, matches);
    const fileCounts = countsFor(matches);
    if (fileCounts.hex > 0 || fileCounts.arbitrary > 0) {
      counts[relativePath] = fileCounts;
    }
  }

  let baseline = null;
  try {
    const parsed = JSON.parse(await readFile(baselinePath, 'utf8'));
    if (!parsed || typeof parsed.files !== 'object' || parsed.files === null) {
      throw new Error('UI token baseline must contain a files object.');
    }
    baseline = parsed.files;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  if (update) {
    const violations = baseline === null ? [] : compareCounts(counts, baseline);
    if (violations.length > 0) {
      printViolations(violations, scans);
      throw new Error(
        'Token baseline update refused because counts would increase.',
      );
    }
    const nextBaseline = updateBaseline(counts, baseline);
    await writeFile(
      baselinePath,
      `${JSON.stringify({ files: nextBaseline }, null, 2)}\n`,
    );
    const total = summarize(nextBaseline);
    console.log(
      `Updated UI token baseline: ${total.hex} hex, ${total.arbitrary} arbitrary, ${total.files} files.`,
    );
    return;
  }

  if (baseline === null) {
    throw new Error(
      'UI token baseline is missing; run with --update to create it.',
    );
  }

  const violations = compareCounts(counts, baseline);
  if (violations.length > 0) {
    printViolations(violations, scans);
    throw new Error(
      `${violations.length} UI token count increase(s) exceed the baseline.`,
    );
  }

  const total = summarize(counts);
  console.log(
    `UI token baseline passed: ${total.hex} hex, ${total.arbitrary} arbitrary, ${total.files} files.`,
  );
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
