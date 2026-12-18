import { readdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const sourceRoot = dirname(fileURLToPath(import.meta.url));
const sourceExtensions = new Set(['.ts', '.tsx', '.css']);
const forbiddenPatterns = [
  /#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})\b/gi,
  /\b(?:rgb|rgba|hsl|hsla)\s*\(/gi,
  /font-family\s*:/gi,
  /\bfont-\[[^\]]+\]/gi,
  /\b(?:bg|text|border|ring|fill|stroke|from|to|outline|divide|placeholder)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/gi,
];

function collectSourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const filePath = join(directory, entry.name);

    if (entry.isDirectory()) return collectSourceFiles(filePath);
    if (!sourceExtensions.has(extname(entry.name))) return [];
    if (entry.name === 'globals.css') return [];
    if (/\.(?:test|spec)\.(?:ts|tsx)$/.test(entry.name)) return [];

    return [filePath];
  });
}

describe('design token usage', () => {
  it('avoids raw colors, font declarations, and default palette classes', () => {
    const violations = collectSourceFiles(sourceRoot).flatMap((filePath) => {
      const source = readFileSync(filePath, 'utf8');
      const relativePath = filePath.slice(sourceRoot.length + 1);

      return forbiddenPatterns.flatMap((pattern) =>
        [...source.matchAll(pattern)].map(
          (match) => `${relativePath}: ${match[0]}`,
        ),
      );
    });

    expect(violations).toEqual([]);
  });
});
