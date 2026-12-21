import { describe, expect, it } from 'vitest';
import {
  buildContactImportPreview,
  parseCsv,
  suggestContactHeaderMapping,
  toCsv,
} from './csv';

describe('parseCsv', () => {
  it('detects semicolons and parses BOM, CRLF, escaped quotes, and newlines', () => {
    const parsed = parseCsv(
      '\uFEFFTelefone;Nome;Observações\r\n(11) 98765-4321;"Pessoa; Teste";"Linha 1\r\nLinha ""2"""\r\n',
    );

    expect(parsed.delimiter).toBe(';');
    expect(parsed.headers).toEqual(['Telefone', 'Nome', 'Observações']);
    expect(parsed.rows).toEqual([
      ['(11) 98765-4321', 'Pessoa; Teste', 'Linha 1\r\nLinha "2"'],
    ]);
  });

  it('detects commas without counting delimiters inside quoted headers or cells', () => {
    const parsed = parseCsv(
      '"WhatsApp, principal",Nome\r\n"+55 11 98765-4321","Contato, Teste"\n',
    );

    expect(parsed.delimiter).toBe(',');
    expect(parsed.headers).toEqual(['WhatsApp, principal', 'Nome']);
    expect(parsed.rows).toEqual([['+55 11 98765-4321', 'Contato, Teste']]);
  });

  it('rejects malformed quoted fields', () => {
    expect(() =>
      parseCsv('Nome;Telefone\r\n"Sem fechamento;+5511999999999'),
    ).toThrow(SyntaxError);
    expect(() =>
      parseCsv('Nome;Telefone\r\nCampo"inválido;+5511999999999'),
    ).toThrow(SyntaxError);
  });
});

describe('contact import CSV mapping', () => {
  it('suggests mappings for Portuguese uCars headers', () => {
    expect(
      suggestContactHeaderMapping([
        'WhatsApp',
        'Nome completo',
        'Etapa',
        'Responsável',
        'Origem',
        'Cidade',
        'Modelo de interesse',
        'Observações',
        'Etiquetas',
      ]),
    ).toEqual({
      phone: '0',
      name: '1',
      stage: '2',
      seller: '3',
      source: '4',
      city: '5',
      model: '6',
      notes: '7',
      tags: '8',
    });
  });

  it('normalizes valid phones and excludes invalid rows from the payload', () => {
    const mapping = suggestContactHeaderMapping([
      'telefone',
      'nome',
      'etiquetas',
    ]);
    const preview = buildContactImportPreview(
      [
        ['(11) 99999-9999', 'Contato válido', 'Teste A; Teste B'],
        ['telefone ausente', 'Contato inválido', ''],
      ],
      mapping,
    );

    expect(preview.rows).toEqual([
      {
        row: 2,
        phone: '+5511999999999',
        name: 'Contato válido',
        tags: ['Teste A', 'Teste B'],
      },
    ]);
    expect(preview.invalidPhoneRows).toEqual([3]);
    expect(preview.previewRows).toEqual([
      {
        row: 2,
        phoneIsValid: true,
        fields: {
          phone: '(11) 99999-9999',
          name: 'Contato válido',
          tags: 'Teste A; Teste B',
        },
      },
      {
        row: 3,
        phoneIsValid: false,
        fields: { phone: 'telefone ausente', name: 'Contato inválido' },
      },
    ]);
  });
});

describe('contact import row numbers and header suggestions', () => {
  it('keeps spreadsheet row numbers after blank rows', () => {
    const parsed = parseCsv(
      'Telefone;Nome\r\n(11) 99999-0001;A\r\n;\r\n(11) 99999-0002;B\r\n',
    );
    const preview = buildContactImportPreview(
      parsed.rows,
      suggestContactHeaderMapping(parsed.headers),
      parsed.rowNumbers,
    );

    expect(preview.rows.map(({ row }) => row)).toEqual([2, 4]);
  });

  it('prefers an exact header over one that only contains the synonym', () => {
    const mapping = suggestContactHeaderMapping([
      'Nome do vendedor',
      'Nome',
      'Telefone',
    ]);

    expect(mapping.name).toBe('1');
    expect(mapping.seller).toBe('0');
  });
});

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
