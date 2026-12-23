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

function toolCallLines(
  toolCall: EvalTurnRecord['toolCalls'][number],
  lineupIntro: string | null | undefined,
): string[] {
  const result = toolCall.result as {
    sent?: unknown;
    models?: unknown;
    intro?: unknown;
  } | null;
  const sent = typeof result?.sent === 'number' ? result.sent : 0;
  if (toolCall.name === 'send_lineup' && Array.isArray(result?.models)) {
    return [
      ...(result?.intro === true && lineupIntro
        ? [`Loja: ${lineupIntro}`]
        : []),
      ...result.models.map(
        (model) => `[Foto enviada pela loja] Esse é o ${String(model)}.`,
      ),
    ];
  }
  if (toolCall.name === 'send_product_photos' && sent > 0) {
    return Array.from({ length: sent }, () => '[Foto enviada pela loja]');
  }
  return [`[ferramenta: ${toolCall.name}]`];
}

export function formatTranscript(turns: EvalTurnRecord[]): string {
  return turns
    .map((turn) => {
      const lines = [`Cliente: ${turn.customerText}`];
      lines.push(
        ...turn.toolCalls.flatMap((toolCall) =>
          toolCallLines(toolCall, turn.lineupIntro),
        ),
      );
      lines.push(...turn.messages.map((message) => `Loja: ${message}`));
      if (turn.handoff) lines.push(`[handoff: ${turn.handoff.reason}]`);
      return lines.join('\n');
    })
    .join('\n\n');
}
