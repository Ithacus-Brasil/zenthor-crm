import type { EvalCustomerMessage, EvalTurnRecord } from './types.js';

export function formatCustomerMessage(message: EvalCustomerMessage): string {
  if (message.type === 'audio') {
    return message.transcript?.trim()
      ? `[Áudio transcrito] ${message.transcript.trim()}`
      : '[Áudio sem transcrição]';
  }
  if (message.type === 'image') {
    return message.body ?? message.caption ?? '[Foto enviada pelo cliente]';
  }
  return message.body ?? message.caption ?? message.transcript ?? '';
}

export function formatTranscript(turns: EvalTurnRecord[]): string {
  return turns
    .map((turn) => {
      const lines = [`Cliente: ${turn.customerText}`];
      lines.push(
        ...turn.toolCalls.map((toolCall) => `[ferramenta: ${toolCall.name}]`),
      );
      lines.push(
        ...Array.from(
          { length: turn.photosSent },
          () => '[Foto enviada pela loja]',
        ),
      );
      lines.push(...turn.messages.map((message) => `Loja: ${message}`));
      if (turn.handoff) lines.push(`[handoff: ${turn.handoff.reason}]`);
      return lines.join('\n');
    })
    .join('\n\n');
}
