import { readdirSync, readFileSync } from 'node:fs';
import { relative, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';

const sourceDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function tsxFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const filePath = resolve(directory, entry.name);
    if (entry.isDirectory()) return tsxFiles(filePath);
    return entry.name.endsWith('.tsx') ? [filePath] : [];
  });
}

function undersizedSecondaryText(sourcePath: string) {
  const source = readFileSync(sourcePath, 'utf8');
  const sourceFile = ts.createSourceFile(
    sourcePath,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const violations: string[] = [];

  function visit(node: ts.Node) {
    if (
      ts.isJsxAttribute(node) &&
      node.name.getText(sourceFile) === 'className' &&
      node.initializer
    ) {
      const className = node.initializer.getText(sourceFile);
      if (
        /\btext-texto2\b/.test(className) &&
        /\btext-\[(?:10|11)px\]\b/.test(className)
      ) {
        const line =
          sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
            .line + 1;
        violations.push(`${relative(sourceDirectory, sourcePath)}:${line}`);
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return violations;
}

describe('static accessibility baseline', () => {
  it('keeps secondary text at 12px or larger', () => {
    const violations = tsxFiles(sourceDirectory).flatMap(
      undersizedSecondaryText,
    );

    expect(violations).toEqual([]);
  });
});
