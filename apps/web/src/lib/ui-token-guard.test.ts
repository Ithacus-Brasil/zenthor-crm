import { describe, expect, it } from 'vitest';
import { scanSource } from '../../scripts/ui-token-guard.mjs';

describe('UI token guard', () => {
  it('scans arbitrary utilities in string and template literals only', () => {
    const utility = ['text-', '[', '13px', ']'].join('');
    const matches = scanSource(`const classes = '${utility}';\n// ${utility}`);

    expect(matches.arbitrary).toEqual([{ line: 1, match: utility }]);
  });

  it('scans template tails after interpolation and the following string', () => {
    const firstUtility = ['text-', '[', '13px', ']'].join('');
    const secondUtility = ['h-', '[', '30px', ']'].join('');
    const source = `cn(\`a \${value} ${firstUtility}\`, '${secondUtility}')`;
    const matches = scanSource(source);

    expect(matches.arbitrary).toEqual([
      { line: 1, match: firstUtility },
      { line: 1, match: secondUtility },
    ]);
  });

  it('ignores data colors but rejects hex utilities', () => {
    const dataColor = '#a1b2c3';
    const colorUtility = ['bg-[', dataColor, ']'].join('');
    const matches = scanSource(
      `const dataColor = '${dataColor}'; const classes = '${colorUtility}';`,
    );

    expect(matches.hex).toEqual([{ line: 1, match: colorUtility }]);
    expect(matches.arbitrary).toEqual([{ line: 1, match: colorUtility }]);
  });

  it('flags the banned green text utility', () => {
    const forbiddenTextColor = 'text-' + 'verde';
    const matches = scanSource(`const classes = '${forbiddenTextColor}';`);

    expect(matches.banned).toEqual([{ line: 1, match: forbiddenTextColor }]);
  });

  it('ignores selector variants and detects arbitrary CSS values', () => {
    const rowGap = ['[', 'row-gap:19px', ']'].join('');
    const redColor = ['[', 'color:red', ']'].join('');
    const textColor = ['text-[', 'color:blue', ']'].join('');
    const dataState = ['data-[', 'state=open', ']'].join('');
    const ariaState = ['aria-[', 'invalid=true', ']'].join('');
    const inputSelector = ['[', 'input:checked', ']:block'].join('');
    const lineHeight = ['text-size-label/', '[1.4]'].join('');
    const source = `const classes = '${rowGap} hover:${redColor} ${textColor} ${dataState} ${ariaState} ${inputSelector} ${lineHeight}';`;
    const matches = scanSource(source);

    expect(matches.arbitrary.map(({ match }) => match)).toEqual([
      rowGap,
      redColor,
      textColor,
      '[1.4]',
    ]);
  });

  it('ignores route parameters and regex character classes', () => {
    const source =
      "revalidatePath('/conversas/[id]'); new RegExp('^products/${id}/[0-9a-f-]{36}$')";
    const matches = scanSource(source);

    expect(matches.arbitrary).toEqual([]);
  });

  it('parses TypeScript angle-bracket assertions', () => {
    const utility = ['h-', '[', '30px', ']'].join('');
    const matches = scanSource(
      `const a = <string>x; const classes = '${utility}';`,
      'src/guard.ts',
    );

    expect(matches.arbitrary).toEqual([{ line: 1, match: utility }]);
  });
});
