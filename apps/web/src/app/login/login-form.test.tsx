// @vitest-environment jsdom

import { act, cleanup, render, screen, waitFor } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LoginActionState } from './actions';
import { LoginForm } from './login-form';

const { loginActionMock } = vi.hoisted(() => ({
  loginActionMock: vi.fn(),
}));

vi.mock('./actions', () => ({ loginAction: loginActionMock }));

const invalidState: LoginActionState = {
  error: 'invalid',
  email: 'ana@example.test',
};

afterEach(cleanup);

beforeEach(() => {
  vi.resetAllMocks();
});

describe('LoginForm', () => {
  it('toggles password visibility and updates its accessible state', async () => {
    const user = userEvent.setup();
    render(<LoginForm nextPath="/conversas" showInactiveError={false} />);

    const password = screen.getByLabelText('Senha *') as HTMLInputElement;
    expect(password.type).toBe('password');
    const showButton = screen.getByRole('button', { name: 'Mostrar senha' });
    expect(showButton.getAttribute('aria-pressed')).toBe('false');
    expect(showButton.getAttribute('aria-controls')).toBe('password');

    await user.click(showButton);

    expect(password.type).toBe('text');
    expect(password.getAttribute('autocapitalize')).toBe('none');
    expect(password.getAttribute('autocorrect')).toBe('off');
    expect(password.getAttribute('spellcheck')).toBe('false');
    const hideButton = screen.getByRole('button', { name: 'Ocultar senha' });
    expect(hideButton.getAttribute('aria-pressed')).toBe('true');
    expect(hideButton.getAttribute('aria-controls')).toBe('password');
  });

  it('announces invalid credentials, associates both fields, and focuses a cleared password', async () => {
    const user = userEvent.setup();
    loginActionMock.mockResolvedValue(invalidState);
    render(<LoginForm nextPath="/conversas" showInactiveError={false} />);

    const email = screen.getByLabelText('E-mail *') as HTMLInputElement;
    const password = screen.getByLabelText('Senha *') as HTMLInputElement;
    await user.type(email, 'ana@example.test');
    await user.type(password, 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('E-mail ou senha inválidos.');
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(password.getAttribute('aria-invalid')).toBe('true');
    expect(email.getAttribute('aria-describedby')).toBe('login-error');
    expect(password.getAttribute('aria-describedby')).toBe('login-error');

    await waitFor(() => {
      expect(email.value).toBe('ana@example.test');
      expect(password.value).toBe('');
      expect(document.activeElement).toBe(password);
    });
  });

  it('shows the inactive account copy from the query state', () => {
    render(<LoginForm nextPath="/conversas" showInactiveError />);

    expect(screen.getByRole('alert').textContent).toContain(
      'Seu usuário está desativado. Fale com o administrador.',
    );
  });

  it('marks the submit button busy while the action is pending', async () => {
    const user = userEvent.setup();
    let resolveAction: (state: LoginActionState) => void = () => {};
    loginActionMock.mockImplementation(
      () =>
        new Promise<LoginActionState>((resolve) => {
          resolveAction = resolve;
        }),
    );
    render(<LoginForm nextPath="/conversas" showInactiveError={false} />);

    await user.type(screen.getByLabelText('E-mail *'), 'ana@example.test');
    await user.type(screen.getByLabelText('Senha *'), 'local-password');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    const submit = screen.getByRole('button', {
      name: 'Entrar',
    }) as HTMLButtonElement;
    await waitFor(() => expect(submit.getAttribute('aria-busy')).toBe('true'));
    expect(submit.disabled).toBe(true);

    await act(async () => {
      resolveAction(invalidState);
    });
    await waitFor(() => expect(submit.getAttribute('aria-busy')).toBeNull());
  });
});
