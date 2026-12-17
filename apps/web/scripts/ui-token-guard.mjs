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
    /(?<=\b[a-z][a-z0-9-]*-[a-z0-9-]*\/)\[[^\]\s]+\]/g,
    /(?<![\w-])\[[a-z-]+:[^\]\s]+\](?!:)/g,
  ],
  hex: [/\b[a-z][a-z0-9-]*-\[[^\]\s]*#[0-9a-fA-F]{3,8}[^\]\s]*\]/g],
  banned: [/\btext-verde\b/g],
};

const selectorVariant = /^(?:(?:group|peer)-)?(?:data|aria)-\[[^\]]+\]$/;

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
            if (kind !== 'arbitrary' || !selectorVariant.test(match[0])) {
              nodeMatches.push({
                index: match.index,
                line: startLine + lineOffset,
                match: match[0],
              });
            }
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
