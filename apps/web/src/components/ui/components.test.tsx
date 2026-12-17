// @vitest-environment jsdom

import { act, cleanup, render, screen, waitFor } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { FocusEventHandler } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Checkbox } from '@/components/ui/checkbox';
import { ConversationRow } from '@/components/ui/conversation-row';
import { CurrencyInput } from '@/components/ui/currency-input';
import { EmptyState } from '@/components/ui/empty-state';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Field, FormGrid } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { NavTabs } from '@/components/ui/nav-tabs';
import { ProgressBar } from '@/components/ui/progress-bar';
import { CardSkeleton, TableSkeleton } from '@/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Toaster } from '@/components/ui/toaster';
import { notify } from '@/lib/notify';

afterEach(cleanup);

function CurrencyInputHarness({
  onBlur,
}: {
  onBlur?: FocusEventHandler<HTMLInputElement>;
} = {}) {
  const [value, setValue] = useState('');

  return (
    <CurrencyInput
      aria-label="Preço"
      onBlur={onBlur}
      onValueChange={setValue}
      value={value}
    />
  );
}

describe('shared UI components', () => {
  it('uses the reviewed Card layout and typography classes', () => {
    render(
      <Card>
        <CardHeader>
          <CardTitle>Título</CardTitle>
          <CardDescription>Descrição</CardDescription>
        </CardHeader>
        <CardContent>Conteúdo</CardContent>
        <CardFooter>Ações</CardFooter>
      </Card>,
    );

    const card = screen.getByText('Título').closest('[data-slot="card"]');
    const header = screen.getByText('Título').parentElement;
    const description = screen.getByText('Descrição');
    const content = screen.getByText('Conteúdo');
    const footer = screen.getByText('Ações');

    expect(card?.className).toContain('rounded-card');
    expect(card?.className).toContain('border-fio');
    expect(card?.className).toContain('bg-branco');
    expect(card?.className).not.toContain('shadow');
    expect(header?.className).toContain('px-6');
    expect(header?.className).toContain('pt-5');
    expect(screen.getByText('Título').className).toContain(
      'text-section-title',
    );
    expect(description.className).toContain('text-section-subtitle');
    expect(content.className).toContain('px-6');
    expect(content.className).toContain('py-5');
    expect(footer.className).toContain('px-6');
    expect(footer.className).toContain('pb-5');
  });

  it('uses the design token classes for Button variants', () => {
    render(
      <>
        <Button variant="primary">Primário</Button>
        <Button>Padrão</Button>
        <Button variant="secondary">Secundário</Button>
        <Button variant="ghost">Discreto</Button>
        <Button variant="destructive">Excluir</Button>
        <Button variant="destructive-solid">Confirmar exclusão</Button>
        <Button variant="link">Saiba mais</Button>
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
    expect(
      screen.getByRole('button', { name: 'Saiba mais' }).className,
    ).toContain('underline-offset-4');
  });

  it('uses the shared Button dimensions for each size', () => {
    render(
      <>
        <Button size="sm">Pequeno</Button>
        <Button>Médio</Button>
        <Button size="lg">Grande</Button>
      </>,
    );

    const smallButton = screen.getByRole('button', { name: 'Pequeno' });
    expect(smallButton.className).toContain('h-8');
    expect(smallButton.className).toContain('px-3');
    expect(smallButton.className).toContain('button-sm');
    expect(smallButton.className).toContain('text-branco');
    expect(screen.getByRole('button', { name: 'Médio' }).className).toContain(
      'h-10',
    );
    expect(screen.getByRole('button', { name: 'Médio' }).className).toContain(
      'px-4',
    );
    expect(screen.getByRole('button', { name: 'Grande' }).className).toContain(
      'h-11',
    );
  });

  it('keeps a no-icon loading Button label in the DOM behind its spinner', () => {
    render(<Button loading>Salvar</Button>);

    const button = screen.getByRole('button', { name: 'Salvar' });
    const spinner = button.querySelector('svg');

    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.textContent).toContain('Salvar');
    expect(button.querySelector('span')?.className).toContain(
      'text-transparent',
    );
    expect(spinner?.getAttribute('class')).toContain('animate-spin');
    expect(spinner?.getAttribute('class')).toContain('left-1/2');
  });

  it('keeps aria-invalid on the inner affixed Input', () => {
    render(<Input aria-invalid="true" aria-label="Preço" prefix="R$" />);

    const input = screen.getByRole('textbox', { name: 'Preço' });
    const wrapper = input.parentElement;

    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(wrapper?.getAttribute('data-invalid')).toBe('true');
    expect(wrapper?.hasAttribute('aria-invalid')).toBe(false);
  });

  it('renders a Minus icon for an indeterminate Checkbox', () => {
    render(<Checkbox aria-label="Indeterminate" checked="indeterminate" />);

    const checkbox = screen.getByRole('checkbox', { name: 'Indeterminate' });

    expect(checkbox.getAttribute('data-state')).toBe('indeterminate');
    expect(checkbox.querySelector('.lucide-minus')).not.toBeNull();
  });

  it('renders an icon-only Button with its tooltip label', async () => {
    const user = userEvent.setup();
    render(<Button aria-label="Adicionar" iconOnly={Plus} />);

    const button = screen.getByRole('button', { name: 'Adicionar' });
    await user.hover(button);

    expect((await screen.findByRole('tooltip')).textContent).toBe('Adicionar');
  });

  it('keeps the Button asChild link API', () => {
    render(
      <Button asChild>
        <Link href="/contatos">Contatos</Link>
      </Button>,
    );

    expect(screen.getByRole('link', { name: 'Contatos' }).className).toContain(
      'bg-marinho',
    );
  });

  it('shows notifications through the shared Toaster', async () => {
    render(<Toaster />);

    await act(async () => {
      notify.success('Salvo', 'As alterações foram aplicadas.');
    });

    expect((await screen.findByText('Salvo')).textContent).toBe('Salvo');
    expect(screen.getByText('As alterações foram aplicadas.').textContent).toBe(
      'As alterações foram aplicadas.',
    );
  });

  it('connects Field labels and descriptions to their control', () => {
    render(
      <Field
        error="Informe um valor válido."
        helper="Digite o valor em reais."
        label="Preço"
        required
      >
        <Input />
      </Field>,
    );

    const input = screen.getByLabelText(/Preço/);
    const describedBy =
      input.getAttribute('aria-describedby')?.split(' ') ?? [];

    expect((input as HTMLInputElement).required).toBe(true);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(describedBy).toHaveLength(2);
    expect(
      document.getElementById(describedBy[0] ?? '')?.textContent,
    ).toContain('Digite o valor em reais.');
    expect(
      document.getElementById(describedBy[1] ?? '')?.textContent,
    ).toContain('Informe um valor válido.');
  });

  it('uses the two-column FormGrid utility', () => {
    render(
      <FormGrid data-testid="form-grid">
        <Input aria-label="Nome" />
        <Input aria-label="Telefone" />
      </FormGrid>,
    );

    expect(screen.getByTestId('form-grid').className.split(/\s+/)).toContain(
      'form-grid',
    );
  });

  it('renders the shared loading skeletons', () => {
    render(
      <>
        <TableSkeleton columns={3} />
        <CardSkeleton />
      </>,
    );

    expect(
      screen.getByRole('status', { name: 'Carregando tabela' }),
    ).toBeTruthy();
    expect(
      screen
        .getByRole('status', { name: 'Carregando tabela' })
        .querySelectorAll('[data-slot="skeleton"]'),
    ).toHaveLength(15);
    expect(
      screen.getByRole('status', { name: 'Carregando cartão' }),
    ).toBeTruthy();
  });

  it('renders the shared EmptyState', () => {
    render(
      <EmptyState
        action={<Button>Novo contato</Button>}
        description="Cadastre um contato para começar."
        icon={Plus}
        title="Nenhum contato"
      />,
    );

    expect(
      screen.getByRole('heading', { name: 'Nenhum contato' }).textContent,
    ).toBe('Nenhum contato');
    expect(
      screen.getByRole('button', { name: 'Novo contato' }).textContent,
    ).toBe('Novo contato');
  });

  it('renders compact EmptyState typography, spacing, icon, and action', () => {
    const { container } = render(
      <EmptyState
        action={<Button size="sm">Limpar filtros</Button>}
        description="Arraste um card para cá."
        icon={Plus}
        size="compact"
        title="Nenhum lead"
      />,
    );

    const emptyState = container.querySelector(
      '[data-slot="empty-state"]',
    ) as HTMLElement;
    const icon = emptyState.querySelector('svg');
    const title = screen.getByRole('heading', { name: 'Nenhum lead' });
    const description = screen.getByText('Arraste um card para cá.');
    const action = screen.getByRole('button', { name: 'Limpar filtros' });

    expect(emptyState.dataset.size).toBe('compact');
    expect(emptyState.className).toContain('py-4');
    expect(icon?.getAttribute('width')).toBe('20');
    expect(title.className).toContain('text-label');
    expect(description.className).toContain('text-meta');
    expect(action.className).toContain('h-8');
  });

  it('formats decimal CurrencyInput values on blur', async () => {
    const user = userEvent.setup();
    render(<CurrencyInputHarness />);

    const input = screen.getByRole('textbox', { name: 'Preço' });
    await user.type(input, '1.250,5');

    expect((input as HTMLInputElement).value).toBe('1.250,5');
    await user.tab();
    expect((input as HTMLInputElement).value).toBe('1.250,50');
  });

  it('formats integer CurrencyInput values on blur and calls onBlur', async () => {
    const user = userEvent.setup();
    const onBlur = vi.fn();
    render(<CurrencyInputHarness onBlur={onBlur} />);

    const input = screen.getByRole('textbox', { name: 'Preço' });
    await user.type(input, '1250');

    expect((input as HTMLInputElement).value).toBe('1250');
    await user.tab();
    expect((input as HTMLInputElement).value).toBe('1.250,00');
    expect(onBlur).toHaveBeenCalledOnce();
  });

  it.each([
    { inputValue: '.250,00', expected: '250,00' },
    { inputValue: ',5', expected: '0,50' },
  ])(
    'normalizes a CurrencyInput value beginning with a separator',
    async ({ inputValue, expected }) => {
      const user = userEvent.setup();
      render(<CurrencyInputHarness />);

      const input = screen.getByRole('textbox', { name: 'Preço' });
      await user.type(input, inputValue);
      await user.tab();

      expect((input as HTMLInputElement).value).toBe(expected);
    },
  );

  it('keeps an emptied CurrencyInput empty', async () => {
    const user = userEvent.setup();
    render(<CurrencyInputHarness />);

    const input = screen.getByRole('textbox', { name: 'Preço' });
    await user.type(input, '1250');
    await user.clear(input);

    expect((input as HTMLInputElement).value).toBe('');
    await user.tab();
    expect((input as HTMLInputElement).value).toBe('');
  });

  it('strips letters while typing into CurrencyInput', async () => {
    const user = userEvent.setup();
    render(<CurrencyInputHarness />);

    const input = screen.getByRole('textbox', { name: 'Preço' });
    await user.type(input, 'a12b3');

    expect((input as HTMLInputElement).value).toBe('123');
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

  it('renders selectable SegmentedControl radio options', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const options = [
      { label: 'Hoje', value: 'today' },
      { label: 'Semana', value: 'week' },
      { label: 'Mês', value: 'month' },
    ] as const;

    const { rerender } = render(
      <SegmentedControl
        aria-label="Período"
        onValueChange={onValueChange}
        options={options}
        value="today"
      />,
    );

    const group = screen.getByRole('radiogroup', { name: 'Período' });
    const today = screen.getByRole('radio', { name: 'Hoje' });
    const week = screen.getByRole('radio', { name: 'Semana' });

    expect(group.className).toContain('h-9');
    expect(group.className).toContain('bg-faixa');
    expect(group.className).toContain('p-1');
    expect(today.className).toContain('bg-branco');
    expect(today.className).toContain('font-semibold');
    expect(today.className).toContain('shadow-sm');
    expect(today.className).toContain('text-marinho');
    expect(week.className).toContain('text-body');
    expect(week.className).toContain('text-texto2');
    expect(week.className).toContain('hover:text-marinho');
    expect(today.getAttribute('aria-checked')).toBe('true');
    expect(today.tabIndex).toBe(0);
    expect(week.getAttribute('aria-checked')).toBe('false');
    expect(week.tabIndex).toBe(-1);

    await user.click(week);

    expect(onValueChange).toHaveBeenCalledWith('week');
    rerender(
      <SegmentedControl
        aria-label="Período"
        onValueChange={onValueChange}
        options={options}
        value="week"
      />,
    );
    expect(
      screen
        .getByRole('radio', { name: 'Semana' })
        .getAttribute('aria-checked'),
    ).toBe('true');
    expect(group.getAttribute('role')).toBe('radiogroup');
  });

  it('renders href options as an accessible segmented navigation', () => {
    render(
      <SegmentedControl
        aria-label="Fase do pipeline"
        options={[
          { href: '/pipeline/pre-vendas', label: 'Pré-vendas', value: 'pre' },
          { href: '/pipeline/vendas', label: 'Vendas', value: 'sales' },
        ]}
        value="pre"
      />,
    );

    const navigation = screen.getByRole('navigation', {
      name: 'Fase do pipeline',
    });
    const selected = screen.getByRole('link', { name: 'Pré-vendas' });
    const unselected = screen.getByRole('link', { name: 'Vendas' });

    expect(navigation.getAttribute('role')).toBeNull();
    expect(navigation.className).toContain('h-9');
    expect(navigation.className).toContain('bg-faixa');
    expect(navigation.className).toContain('p-1');
    expect(selected.getAttribute('href')).toBe('/pipeline/pre-vendas');
    expect(selected.getAttribute('aria-current')).toBe('page');
    expect(selected.tabIndex).toBe(0);
    expect(selected.className).toContain('bg-branco');
    expect(selected.className).toContain('font-semibold');
    expect(selected.className).toContain('shadow-sm');
    expect(selected.className).toContain('text-marinho');
    expect(unselected.getAttribute('aria-current')).toBeNull();
    expect(unselected.tabIndex).toBe(0);
    expect(unselected.className).toContain('text-texto2');
    expect(unselected.className).toContain('hover:text-marinho');
  });

  it('moves and selects options with arrow keys', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(
      <SegmentedControl
        aria-label="Período"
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
    await user.keyboard('{ArrowDown}');
    expect(onValueChange).toHaveBeenLastCalledWith('month');
    expect(document.activeElement).toBe(
      screen.getByRole('radio', { name: 'Mês' }),
    );
    await user.keyboard('{ArrowLeft}');
    expect(onValueChange).toHaveBeenLastCalledWith('week');
  });

  it('moves to the first and last option with Home and End', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(
      <SegmentedControl
        aria-label="Período"
        onValueChange={onValueChange}
        options={[
          { label: 'Hoje', value: 'today' },
          { label: 'Semana', value: 'week' },
          { label: 'Mês', value: 'month' },
        ]}
        value="week"
      />,
    );

    screen.getByRole('radio', { name: 'Semana' }).focus();
    await user.keyboard('{Home}');
    expect(onValueChange).toHaveBeenLastCalledWith('today');
    expect(document.activeElement).toBe(
      screen.getByRole('radio', { name: 'Hoje' }),
    );
    await user.keyboard('{End}');
    expect(onValueChange).toHaveBeenLastCalledWith('month');
    expect(document.activeElement).toBe(
      screen.getByRole('radio', { name: 'Mês' }),
    );
  });

  it('marks the active NavTabs item as the current page', () => {
    render(
      <NavTabs
        aria-label="Navegação do estoque"
        items={[
          { href: '/estoque', label: 'Modelos', active: true },
          { href: '/estoque/arquivos', label: 'Arquivos', active: false },
        ]}
      />,
    );

    expect(
      screen
        .getByRole('link', { name: 'Modelos' })
        .getAttribute('aria-current'),
    ).toBe('page');
    expect(
      screen
        .getByRole('link', { name: 'Arquivos' })
        .getAttribute('aria-current'),
    ).toBeNull();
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
