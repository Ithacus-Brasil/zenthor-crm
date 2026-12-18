// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AutomationsPauseControl } from './automations-pause-control';

const mocks = vi.hoisted(() => ({
  updatePaused: vi.fn(),
}));

vi.mock('@/app/(app)/contatos/actions', () => ({
  updateContactAutomationsPausedAction: mocks.updatePaused,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('AutomationsPauseControl', () => {
  it('saves the pause state and shows the paused badge', async () => {
    const onUpdated = vi.fn();
    mocks.updatePaused.mockResolvedValue({ ok: true });
    render(
      <AutomationsPauseControl
        contactId="contact-1"
        onUpdated={onUpdated}
        paused={false}
      />,
    );

    await act(async () => {
      fireEvent.click(
        screen.getByRole('switch', {
          name: 'Pausar mensagens automáticas',
        }),
      );
      await Promise.resolve();
    });

    expect(mocks.updatePaused).toHaveBeenCalledWith('contact-1', true);
    expect(onUpdated).toHaveBeenCalledOnce();
    expect(screen.getByText('Automações pausadas')).not.toBeNull();
  });

  it('displays the paused badge for an already paused contact', () => {
    render(
      <AutomationsPauseControl
        contactId="contact-1"
        onUpdated={vi.fn()}
        paused
      />,
    );

    expect(screen.getByText('Automações pausadas')).not.toBeNull();
    expect(
      (screen.getByRole('switch') as HTMLButtonElement).getAttribute(
        'data-state',
      ),
    ).toBe('checked');
  });
});
