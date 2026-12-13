import { describe, expect, it } from 'vitest';
import { formatVisitTime, renderTemplate } from '../src/templates.js';

describe('renderTemplate', () => {
  it('resolves the first name and trims provided values', () => {
    expect(
      renderTemplate('Oi, {name}! {model} na {store_name} às {time}.', {
        name: '  Mariana de Souza ',
        model: ' ZTX Pro ',
        store_name: ' Zenthor EV ',
        time: ' 10h30 ',
      }),
    ).toMatchObject({
      text: 'Oi, Mariana! ZTX Pro na Zenthor EV às 10h30.',
      unresolvedVariables: [],
    });
  });

  it('marks missing known values and preserves unknown variables', () => {
    expect(renderTemplate('{name} {time} {custom}')).toEqual({
      text: '  {custom}',
      unresolvedVariables: ['name', 'time'],
      previewSegments: [
        { text: '{name}', unresolvedVariable: 'name' },
        { text: ' ' },
        { text: '{time}', unresolvedVariable: 'time' },
        { text: ' ' },
        { text: '{custom}' },
      ],
    });
  });

  it('renders seller_name without changing the existing template variables', () => {
    expect(
      renderTemplate(
        'Oi, {name}. Vou te passar para {seller_name}, da {store_name}; modelo {model}, às {time}.',
        {
          name: '  Mariana de Souza ',
          seller_name: ' Eduardo Santos ',
          store_name: ' Zenthor EV ',
          model: ' ZTX Pro ',
          time: ' 10h30 ',
        },
      ),
    ).toMatchObject({
      text: 'Oi, Mariana. Vou te passar para Eduardo Santos, da Zenthor EV; modelo ZTX Pro, às 10h30.',
      unresolvedVariables: [],
    });
  });
});

describe('formatVisitTime', () => {
  it('formats visit times in the requested timezone', () => {
    expect(
      formatVisitTime(
        new Date('2026-12-12T13:00:00.000Z'),
        'America/Sao_Paulo',
      ),
    ).toBe('10h');
    expect(
      formatVisitTime(
        new Date('2026-12-12T13:30:00.000Z'),
        'America/Sao_Paulo',
      ),
    ).toBe('10h30');
  });
});
