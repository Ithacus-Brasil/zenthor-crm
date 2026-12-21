// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@/test-utils';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ImportContactsForm } from './import-contacts-form';

const mocks = vi.hoisted(() => ({
  importContactsAction: vi.fn(),
}));

vi.mock('@/app/(app)/contatos/actions', () => ({
  importContactsAction: mocks.importContactsAction,
}));

vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: ComponentProps<'a'>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

function csvFile(contents: string) {
  const file = new File([contents], 'ucars.csv', { type: 'text/csv' });
  Object.defineProperty(file, 'text', {
    value: async () => contents,
  });
  return file;
}

function uploadCsv(contents: string) {
  const input = screen.getByLabelText(/Selecione o arquivo CSV/);
  fireEvent.change(input, {
    target: { files: [csvFile(contents)] },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.importContactsAction.mockResolvedValue({
    created: 1,
    updated: 0,
    errors: [],
  });
});

afterEach(() => cleanup());

describe('ImportContactsForm', () => {
  it('requires a phone column before allowing import', async () => {
    render(<ImportContactsForm />);
    uploadCsv('Nome\r\nContato de Teste\r\n');

    expect(
      await screen.findByText('Mapeie uma coluna de telefone para continuar.'),
    ).toBeTruthy();
    expect(
      screen
        .getByRole('button', { name: 'Importar contatos' })
        .hasAttribute('disabled'),
    ).toBe(true);
    expect(mocks.importContactsAction).not.toHaveBeenCalled();
  });

  it('sends large files in requests of at most 250 rows and sums the results', async () => {
    const user = userEvent.setup();
    render(<ImportContactsForm />);
    const lines = Array.from(
      { length: 600 },
      (_, index) => `(11) 9${String(10000000 + index)};Contato ${index}`,
    );
    uploadCsv(`Telefone;Nome\r\n${lines.join('\r\n')}\r\n`);

    expect(await screen.findByText('Prévia dos contatos')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Importar contatos' }));

    await waitFor(() => {
      expect(mocks.importContactsAction).toHaveBeenCalledTimes(3);
    });
    const sizes = mocks.importContactsAction.mock.calls.map(
      ([rows]) => (rows as unknown[]).length,
    );
    expect(sizes).toEqual([250, 250, 100]);
    expect(
      await screen.findByText('3 criados, 0 atualizados, 0 erros.'),
    ).toBeTruthy();
  });

  it('splits requests by size when rows carry long notes', async () => {
    const user = userEvent.setup();
    render(<ImportContactsForm />);
    const note = 'x'.repeat(3900);
    const lines = Array.from(
      { length: 200 },
      (_, index) => `(11) 9${String(10000000 + index)};${note}`,
    );
    uploadCsv(`Telefone;Observações\r\n${lines.join('\r\n')}\r\n`);

    expect(await screen.findByText('Prévia dos contatos')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Importar contatos' }));

    await waitFor(() => {
      expect(mocks.importContactsAction).toHaveBeenCalledTimes(2);
    });
    for (const [rows] of mocks.importContactsAction.mock.calls) {
      expect(JSON.stringify(rows).length).toBeLessThan(700_000);
    }
  });

  it('sends only valid phone rows and shows a row-numbered errors table', async () => {
    const user = userEvent.setup();
    mocks.importContactsAction.mockResolvedValue({
      created: 0,
      updated: 1,
      errors: [
        {
          row: 2,
          field: 'stage',
          message: 'Etapa não encontrada.',
        },
      ],
    });
    render(<ImportContactsForm />);
    uploadCsv(
      'Telefone;Nome\r\n(11) 99999-9999;Contato válido\r\ninválido;Contato sem telefone\r\n',
    );

    expect(await screen.findByText('Prévia dos contatos')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Importar contatos' }));

    await waitFor(() => {
      expect(mocks.importContactsAction).toHaveBeenCalledWith([
        {
          row: 2,
          phone: '+5511999999999',
          name: 'Contato válido',
          tags: [],
        },
      ]);
    });
    expect(
      await screen.findByText('0 criados, 1 atualizados, 2 erros.'),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: 'Erros da importação' }),
    ).toBeTruthy();
    const errorTable = screen.getAllByRole('table').at(-1);
    expect(errorTable).toBeTruthy();
    expect(
      within(errorTable as HTMLElement).getByRole('columnheader', {
        name: 'Linha',
      }),
    ).toBeTruthy();
    expect(
      within(errorTable as HTMLElement).getByRole('columnheader', {
        name: 'Campo',
      }),
    ).toBeTruthy();
    expect(
      within(errorTable as HTMLElement).getByRole('columnheader', {
        name: 'Mensagem',
      }),
    ).toBeTruthy();
    expect(screen.getByText('Etapa não encontrada.')).toBeTruthy();
    expect(
      screen.getByText('Telefone inválido; esta linha não será importada.'),
    ).toBeTruthy();
    expect(
      screen
        .getByRole('link', { name: 'Voltar para Contatos' })
        .getAttribute('href'),
    ).toBe('/contatos');
  });
});
