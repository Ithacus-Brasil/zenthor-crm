import { describe, expect, it } from 'vitest';
import { createOpenAiProvider, getAiModels } from './config.js';
import { computeCostUsd } from './pricing.js';
import type { ChatResult } from './provider.js';
import { GuardedLlm } from './guarded-llm.js';
import { AGENT_RESPONSE_SCHEMA, TOOL_DEFINITIONS } from './tools.js';

const liveTestEnabled = process.env.OPENAI_LIVE_TEST === '1';

describe('OpenAI live smoke test', () => {
  it.skipIf(!liveTestEnabled)(
    'makes one chat call with the real tools and response schema',
    async () => {
      const llm = new GuardedLlm(createOpenAiProvider(), {
        record: async () => {},
      });
      let result: ChatResult;
      try {
        result = await llm.chat(
          {
            purpose: 'test_reply',
            mode: 'test',
            conversationId: null,
            aiTurnId: null,
            userId: null,
            loadGuardState: async () => null,
          },
          {
            model: getAiModels().chatModel,
            messages: [
              {
                role: 'system',
                content:
                  'Você atende pelo WhatsApp em português do Brasil. No estoque disponível há um modelo: Zenthor ZTX Pro, 1000 W, 45 km/h, 60 km de autonomia, cor vermelha. Use get_inventory antes de falar de disponibilidade. Responda no formato JSON pedido.',
              },
              { role: 'user', content: 'oi, quero ver a ZTX' },
            ],
            tools: TOOL_DEFINITIONS,
            responseSchema: {
              name: 'agent_response',
              schema: AGENT_RESPONSE_SCHEMA,
            },
          },
        );
      } catch {
        throw new Error('live_openai_smoke_failed');
      }

      let validJson = false;
      if (result.content) {
        try {
          const response: unknown = JSON.parse(result.content);
          validJson =
            typeof response === 'object' &&
            response !== null &&
            'messages' in response &&
            Array.isArray(response.messages) &&
            response.messages.every((message) => typeof message === 'string') &&
            'notes' in response &&
            Array.isArray(response.notes) &&
            response.notes.every((note) => typeof note === 'string');
        } catch {
          validJson = false;
        }
      }
      expect(validJson || result.toolCalls.length > 0).toBe(true);
      process.stdout.write(
        `${JSON.stringify({
          result: 'pass',
          rounds: 1,
          inputTokens: result.usage.inputTokens,
          cachedInputTokens: result.usage.cachedInputTokens,
          outputTokens: result.usage.outputTokens,
          costUsd: computeCostUsd(result.model, {
            tokens: result.usage,
          }),
        })}\n`,
      );
    },
    45_000,
  );
});
