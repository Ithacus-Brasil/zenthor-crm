import { describe, expect, it } from 'vitest';
import {
  compareCounts,
  scanSource,
  updateBaseline,
} from '../../scripts/ui-token-guard.mjs';

describe('UI token guard', () => {
  it('scans hex and arbitrary values in string and template literals only', () => {
    const matches = scanSource(
      `const color = '#abc';\nconst utility = \`bg-[#a1b2c3]\`;\n// '#deadbeef'`,
    );

    expect(matches.hex).toEqual([
      { line: 1, match: '#abc' },
      { line: 2, match: '#a1b2c3' },
    ]);
    expect(matches.arbitrary).toEqual([{ line: 2, match: 'bg-[#a1b2c3]' }]);
  });

  it('scans template tails after interpolation and the following string', () => {
    const matches = scanSource("cn(`a ${x} text-[10px]`, 'h-[30px]')");

    expect(matches.arbitrary).toEqual([
      { line: 1, match: 'text-[10px]' },
      { line: 1, match: 'h-[30px]' },
    ]);
  });

  it('flags the banned green text utility', () => {
    const forbiddenTextColor = 'text-' + 'verde';
    const matches = scanSource(`const classes = '${forbiddenTextColor}';`);

    expect(matches.banned).toEqual([{ line: 1, match: forbiddenTextColor }]);
  });

  it('continues scanning later interpolated templates', () => {
    const matches = scanSource(
      'const first = `a ${x} text-[10px]`; const second = `b ${y} h-[30px]`;',
    );

    expect(matches.arbitrary).toEqual([
      { line: 1, match: 'text-[10px]' },
      { line: 1, match: 'h-[30px]' },
    ]);
  });

  it('parses .ts files with TypeScript angle-bracket assertions', () => {
    const matches = scanSource(
      "const a = <string>x; const c = 'h-[30px]';",
      'src/guard.ts',
    );

    expect(matches.arbitrary).toEqual([{ line: 1, match: 'h-[30px]' }]);
  });

  it('counts arbitrary CSS properties without double-counting utilities or arrays', () => {
    const matches = scanSource(
      "const classes = '[row-gap:19px] hover:[color:red] text-[color:blue] aria-[invalid=true] [1, 2]';",
    );

    expect(matches.arbitrary).toEqual([
      { line: 1, match: '[row-gap:19px]' },
      { line: 1, match: '[color:red]' },
      { line: 1, match: 'text-[color:blue]' },
      { line: 1, match: 'aria-[invalid=true]' },
    ]);
  });

  it('ignores selector variants but counts responsive arbitrary properties', () => {
    const matches = scanSource(
      "const classes = '[input:checked]:block md:[row-gap:19px]';",
    );

    expect(matches.arbitrary).toEqual([{ line: 1, match: '[row-gap:19px]' }]);
  });

  it('fails when an existing file count increases', () => {
    const violations = compareCounts(
      { 'src/page.tsx': { arbitrary: 0, hex: 2 } },
      { 'src/page.tsx': { arbitrary: 0, hex: 1 } },
    );

    expect(violations).toEqual([
      {
        actual: 2,
        allowed: 1,
        file: 'src/page.tsx',
        kind: 'hex',
      },
    ]);
  });

  it('allows a decrease', () => {
    expect(
      compareCounts(
        { 'src/page.tsx': { arbitrary: 0, hex: 1 } },
        { 'src/page.tsx': { arbitrary: 0, hex: 2 } },
      ),
    ).toEqual([]);
  });

  it('fails when a new file contains matches', () => {
    const violations = compareCounts(
      { 'src/new.tsx': { arbitrary: 1, hex: 0 } },
      {},
    );

    expect(violations).toEqual([
      {
        actual: 1,
        allowed: 0,
        file: 'src/new.tsx',
        kind: 'arbitrary',
      },
    ]);
  });

  it('refuses to update the baseline when counts would increase', () => {
    expect(() =>
      updateBaseline(
        { 'src/page.tsx': { arbitrary: 0, hex: 2 } },
        { 'src/page.tsx': { arbitrary: 0, hex: 1 } },
      ),
    ).toThrow('Token baseline update refused');
  });
});
