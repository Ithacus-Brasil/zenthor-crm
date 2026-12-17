import ts from 'typescript';

const literalTokenKinds = new Set([
  ts.SyntaxKind.StringLiteral,
  ts.SyntaxKind.NoSubstitutionTemplateLiteral,
  ts.SyntaxKind.TemplateHead,
  ts.SyntaxKind.TemplateMiddle,
  ts.SyntaxKind.TemplateTail,
]);

const matchers = {
  arbitrary: [
    /\b[a-z][a-z0-9-]*-\[[^\]\s]+\]/g,
    /(?<![\w-])\[[a-z-]+:[^\]\s]+\](?!:)/g,
  ],
  hex: [/#[0-9a-fA-F]{3,8}\b/g],
  banned: [/\btext-verde\b/g],
};

/**
 * @param {string} source
 * @param {string} [name]
 * @returns {{ arbitrary: { line: number, match: string }[], hex: { line: number, match: string }[], banned: { line: number, match: string }[] }}
 */
export function scanSource(source, name = 'source.tsx') {
  const matches = { arbitrary: [], hex: [], banned: [] };
  const scriptKind = name.endsWith('.tsx')
    ? ts.ScriptKind.TSX
    : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(
    name,
    source,
    ts.ScriptTarget.Latest,
    true,
    scriptKind,
  );

  function visit(node) {
    if (literalTokenKinds.has(node.kind)) {
      const text = node.text;
      const startLine =
        sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
          .line + 1;

      for (const kind of Object.keys(matchers)) {
        const nodeMatches = [];
        for (const matcher of matchers[kind]) {
          matcher.lastIndex = 0;
          let match = matcher.exec(text);
          while (match) {
            const lineOffset =
              text.slice(0, match.index).split(/\r?\n/).length - 1;
            nodeMatches.push({
              index: match.index,
              line: startLine + lineOffset,
              match: match[0],
            });
            match = matcher.exec(text);
          }
        }
        nodeMatches.sort((first, second) => first.index - second.index);
        matches[kind].push(
          ...nodeMatches.map(({ line, match }) => ({ line, match })),
        );
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);

  return matches;
}

/**
 * @typedef {{ arbitrary: number, hex: number }} TokenCounts
 * @typedef {Record<string, TokenCounts>} FileCounts
 */

/**
 * @param {FileCounts} current
 * @param {FileCounts} baseline
 * @returns {{ actual: number, allowed: number, file: string, kind: 'arbitrary' | 'hex' }[]}
 */
export function compareCounts(current, baseline) {
  const violations = [];

  for (const file of Object.keys(current).sort()) {
    const counts = current[file];
    const previous = baseline[file] ?? { arbitrary: 0, hex: 0 };
    for (const kind of ['hex', 'arbitrary']) {
      if (counts[kind] > previous[kind]) {
        violations.push({
          actual: counts[kind],
          allowed: previous[kind],
          file,
          kind,
        });
      }
    }
  }

  return violations;
}

/**
 * @param {FileCounts} current
 * @param {FileCounts | null} baseline
 * @returns {FileCounts}
 */
export function updateBaseline(current, baseline) {
  if (baseline !== null && compareCounts(current, baseline).length > 0) {
    throw new Error(
      'Token baseline update refused because counts would increase.',
    );
  }

  return Object.fromEntries(
    Object.entries(current)
      .sort(([first], [second]) => first.localeCompare(second))
      .map(([file, counts]) => [
        file,
        { arbitrary: counts.arbitrary, hex: counts.hex },
      ]),
  );
}
