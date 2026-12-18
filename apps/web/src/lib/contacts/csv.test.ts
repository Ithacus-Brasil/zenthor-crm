import { describe, expect, it } from 'vitest';
import { toCsv } from './csv';

describe('toCsv', () => {
  it('uses a UTF-8 BOM, semicolons, and CRLF line endings', () => {
    expect(toCsv(['Nome', 'Status'], [['Ana', 'Lead']])).toBe(
      '\uFEFFNome;Status\r\nAna;Lead\r\n',
    );
  });

  it('quotes delimiters and line breaks and doubles embedded quotes', () => {
    expect(
      toCsv(['Nome', 'Observações'], [['Ana; Silva', 'Diz "oi"\r\nok']]),
    ).toBe('\uFEFFNome;Observações\r\n"Ana; Silva";"Diz ""oi""\r\nok"\r\n');
  });

  it('prefixes formula-like values with an apostrophe', () => {
    expect(
      toCsv(
        ['a', 'b', 'c', 'd', 'e', 'f'],
        [['=1+1', '+cmd', '-1', '@SUM(1)', '\ttext', '\rtext']],
      ),
    ).toBe(
      "\uFEFFa;b;c;d;e;f\r\n'=1+1;'+cmd;'-1;'@SUM(1);'\ttext;\"'\rtext\"\r\n",
    );
  });

  it('renders nullish values as empty fields', () => {
    expect(toCsv(['Nome', 'Cidade'], [[null, undefined]])).toBe(
      '\uFEFFNome;Cidade\r\n;\r\n',
    );
  });
});
