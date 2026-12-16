// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { ConversationRow } from '@/components/ui/conversation-row';
import { Modal } from '@/components/ui/modal';
import { ProgressBar } from '@/components/ui/progress-bar';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SegmentedControl } from '@/components/ui/segmented-control';

afterEach(cleanup);

describe('shared UI components', () => {
  it('uses the design token classes for Button variants', () => {
    render(
      <>
        <Button variant="primary">Primário</Button>
        <Button>Padrão</Button>
        <Button variant="secondary">Secundário</Button>
        <Button variant="ghost">Discreto</Button>
        <Button variant="destructive">Excluir</Button>
        <Button variant="destructive-solid">Confirmar exclusão</Button>
      </>,
    );

    expect(
      screen.getByRole('button', { name: 'Primário' }).className,
    ).toContain('bg-marinho');
    expect(screen.getByRole('button', { name: 'Padrão' }).className).toContain(
      'bg-marinho',
    );
    expect(
      screen.getByRole('button', { name: 'Secundário' }).className,
    ).toContain('border-fio');
    expect(
      screen.getByRole('button', { name: 'Discreto' }).className,
    ).toContain('hover:bg-fundo');
    expect(screen.getByRole('button', { name: 'Excluir' }).className).toContain(
      'border-alerta-borda',
    );
    expect(
      screen.getByRole('button', { name: 'Confirmar exclusão' }).className,
    ).toContain('bg-alerta');
  });

  it('keeps the label and disables a loading Button', () => {
    render(<Button loading>Salvar</Button>);

    const button = screen.getByRole('button', { name: 'Salvar' });

    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button.querySelector('[aria-hidden="true"]')).toHaveClass(
      'animate-spin',
    );
  });

  it('derives avatar initials from names', () => {
    render(
      <>
        <Avatar name="Maria Clara Souza" />
        <Avatar name="Ulisses" />
      </>,
    );

    expect(
      screen.getByRole('img', { name: 'Maria Clara Souza' }).textContent,
    ).toBe('MC');
    expect(screen.getByRole('img', { name: 'Ulisses' }).textContent).toBe('UL');
  });

  it('exposes Chip selection with aria-pressed', async () => {
    const user = userEvent.setup();
    const onSelectedChange = vi.fn();

    render(
      <Chip onSelectedChange={onSelectedChange} selected>
        Qualificado
      </Chip>,
    );

    const chip = screen.getByRole('button', { name: 'Qualificado' });
    expect(chip.getAttribute('aria-pressed')).toBe('true');

    await user.click(chip);

    expect(onSelectedChange).toHaveBeenCalledWith(false);
  });

  it('moves through SegmentedControl options with arrow keys', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(
      <SegmentedControl
        ariaLabel="Período"
        onValueChange={onValueChange}
        options={[
          { label: 'Hoje', value: 'today' },
          { label: 'Semana', value: 'week' },
          { label: 'Mês', value: 'month' },
        ]}
        value="today"
      />,
    );

    screen.getByRole('radio', { name: 'Hoje' }).focus();
    await user.keyboard('{ArrowRight}');

    expect(onValueChange).toHaveBeenCalledWith('week');
    expect(document.activeElement).toBe(
      screen.getByRole('radio', { name: 'Semana' }),
    );
  });

  it('renders and submits the selected default value in Select', async () => {
    const user = userEvent.setup();
    let submittedRole: FormDataEntryValue | null = null;
    const select = (
      <Select defaultValue="seller" name="role">
        <SelectTrigger aria-label="Perfil">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="admin">Administrador</SelectItem>
          <SelectItem value="seller">Vendedor</SelectItem>
        </SelectContent>
      </Select>
    );
    const serverDocument = new DOMParser().parseFromString(
      renderToString(select),
      'text/html',
    );

    expect(
      serverDocument.querySelector('[role="combobox"]')?.textContent,
    ).toContain('Vendedor');

    render(
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submittedRole = new FormData(event.currentTarget).get('role');
        }}
      >
        {select}
        <button type="submit">Salvar perfil</button>
      </form>,
    );

    expect(
      screen.getByRole('combobox', { name: 'Perfil' }).textContent,
    ).toContain('Vendedor');
    await user.click(screen.getByRole('button', { name: 'Salvar perfil' }));

    expect(submittedRole).toBe('seller');
  });

  it('clamps ProgressBar values and exposes the ARIA range', () => {
    render(
      <>
        <ProgressBar label="Abaixo" value={-12} />
        <ProgressBar label="Acima" value={145} />
      </>,
    );

    expect(
      screen
        .getByRole('progressbar', { name: 'Abaixo' })
        .getAttribute('aria-valuenow'),
    ).toBe('0');
    expect(
      screen
        .getByRole('progressbar', { name: 'Abaixo' })
        .getAttribute('aria-valuemin'),
    ).toBe('0');
    expect(
      screen
        .getByRole('progressbar', { name: 'Abaixo' })
        .getAttribute('aria-valuemax'),
    ).toBe('100');
    expect(
      screen
        .getByRole('progressbar', { name: 'Acima' })
        .getAttribute('aria-valuenow'),
    ).toBe('100');
  });

  it('closes Modal from the close icon and Cancelar', async () => {
    function ModalFixture() {
      const [open, setOpen] = useState(true);

      return (
        <Modal
          confirmLabel="Salvar"
          onOpenChange={setOpen}
          open={open}
          subtitle="Confira os dados antes de continuar."
          title="Editar oportunidade"
        >
          <p>Conteúdo do modal</p>
        </Modal>
      );
    }

    const user = userEvent.setup();

    render(<ModalFixture />);
    await user.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    cleanup();
    render(<ModalFixture />);
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('submits an associated form from the Modal confirmation button', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    render(
      <Modal
        confirmForm="modal-submit-form"
        confirmType="submit"
        onOpenChange={vi.fn()}
        open
        title="Registrar venda"
      >
        <form
          id="modal-submit-form"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        />
      </Modal>,
    );

    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it('restores focus to the opener after closing with Escape', async () => {
    function ModalWithOpener() {
      const [open, setOpen] = useState(false);

      return (
        <>
          <button onClick={() => setOpen(true)} type="button">
            Abrir motivo
          </button>
          <Modal onOpenChange={setOpen} open={open} title="Motivo da perda">
            <p>Selecione um motivo.</p>
          </Modal>
        </>
      );
    }

    const user = userEvent.setup();

    render(<ModalWithOpener />);
    const opener = screen.getByRole('button', { name: 'Abrir motivo' });
    opener.focus();
    await user.click(opener);
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(document.activeElement).toBe(opener);
    });
  });

  it('hides the unread badge when there are no unread messages', () => {
    render(
      <ConversationRow
        name="Mariana Costa"
        preview="Até amanhã."
        stage="Visita marcada"
        time="10:42"
        unreadCount={0}
      />,
    );

    expect(screen.queryByRole('status')).toBeNull();
  });
});
