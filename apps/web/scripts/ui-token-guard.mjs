import ts from 'typescript';

const literalTokenKinds = new Set([
  ts.SyntaxKind.StringLiteral,
  ts.SyntaxKind.NoSubstitutionTemplateLiteral,
  ts.SyntaxKind.TemplateHead,
  ts.SyntaxKind.TemplateMiddle,
  ts.SyntaxKind.TemplateTail,
]);

const matchers = {
  arbitrary: /\b[a-z][a-z0-9-]*-\[[^\]\s]+\]/g,
  hex: /#[0-9a-fA-F]{3,8}\b/g,
};

function lineStartsFor(source) {
  const starts = [0];
  for (let index = 0; index < source.length; index += 1) {
    if (source.charCodeAt(index) === 10) starts.push(index + 1);
  }
  return starts;
}

function lineAt(index, lineStarts) {
  let lower = 0;
  let upper = lineStarts.length;

  while (lower < upper) {
    const middle = Math.floor((lower + upper) / 2);
    if (lineStarts[middle] <= index) lower = middle + 1;
    else upper = middle;
  }

  return lower;
}

/**
 * @param {string} source
 * @returns {{ arbitrary: { line: number, match: string }[], hex: { line: number, match: string }[] }}
 */
export function scanSource(source) {
  const matches = { arbitrary: [], hex: [] };
  const lineStarts = lineStartsFor(source);
  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    false,
    ts.LanguageVariant.JSX,
    source,
  );

  for (
    let token = scanner.scan();
    token !== ts.SyntaxKind.EndOfFileToken;
    token = scanner.scan()
  ) {
    if (!literalTokenKinds.has(token)) continue;

    const tokenStart = scanner.getTokenPos();
    const tokenText = scanner.getTokenText();
    for (const kind of Object.keys(matchers)) {
      const matcher = matchers[kind];
      matcher.lastIndex = 0;
      let match = matcher.exec(tokenText);
      while (match) {
        matches[kind].push({
          line: lineAt(tokenStart + match.index, lineStarts),
          match: match[0],
        });
        match = matcher.exec(tokenText);
      }
    }
  }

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
