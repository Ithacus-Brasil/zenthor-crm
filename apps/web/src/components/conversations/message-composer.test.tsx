// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MessageComposer } from './message-composer';

afterEach(cleanup);

describe('MessageComposer', () => {
  it('does not submit Enter while an IME composition is active', () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(
      <MessageComposer
        conversationId="conversation-1"
        disabled={false}
        onSend={onSend}
      />,
    );
    const textarea = screen.getByRole('textbox');
    fireEvent.change(textarea, { target: { value: 'Mensagem' } });

    fireEvent.keyDown(textarea, {
      code: 'Enter',
      isComposing: true,
      key: 'Enter',
      keyCode: 13,
    });

    expect(onSend).not.toHaveBeenCalled();
  });

  it('does not submit Enter when the IME key code is 229', () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(
      <MessageComposer
        conversationId="conversation-1"
        disabled={false}
        onSend={onSend}
      />,
    );
    const textarea = screen.getByRole('textbox');
    fireEvent.change(textarea, { target: { value: 'Mensagem' } });

    fireEvent.keyDown(textarea, {
      code: 'Enter',
      isComposing: false,
      key: 'Enter',
      keyCode: 229,
    });

    expect(onSend).not.toHaveBeenCalled();
  });

  it('submits a regular Enter', () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(
      <MessageComposer
        conversationId="conversation-1"
        disabled={false}
        onSend={onSend}
      />,
    );
    const textarea = screen.getByRole('textbox');
    fireEvent.change(textarea, { target: { value: 'Mensagem' } });

    fireEvent.keyDown(textarea, {
      code: 'Enter',
      isComposing: false,
      key: 'Enter',
      keyCode: 13,
    });

    expect(onSend).toHaveBeenCalledWith('Mensagem');
  });
});
