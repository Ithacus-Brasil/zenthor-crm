import OpenAI from 'openai';
import { describe, expect, it, vi } from 'vitest';
import { OpenAiProvider } from '../src/openai-provider.js';
import type { ChatRequest, TranscriptionRequest } from '../src/provider.js';
import { AGENT_RESPONSE_SCHEMA, TOOL_DEFINITIONS } from '../src/tools.js';

type MockOpenAiClient = {
  chat: {
    completions: {
      create: ReturnType<typeof vi.fn>;
    };
  };
  audio: {
    transcriptions: {
      create: ReturnType<typeof vi.fn>;
    };
  };
};

function mockProvider() {
  const provider = new OpenAiProvider('unit-test-key');
  const mockClient: MockOpenAiClient = {
    chat: {
      completions: {
        create: vi.fn().mockResolvedValue({
          choices: [
            {
              message: {
                content: null,
                tool_calls: [
                  {
                    id: 'call-1',
                    type: 'function',
                    function: {
                      name: 'get_inventory',
                      arguments: '{"model":null}',
                    },
                  },
                ],
              },
            },
          ],
          model: 'gpt-4.1-mini-2025-04-14',
          usage: {
            prompt_tokens: 42,
            prompt_tokens_details: { cached_tokens: 7 },
            completion_tokens: 11,
          },
        }),
      },
    },
    audio: {
      transcriptions: {
        create: vi.fn().mockResolvedValue({ text: 'Olá, quero ver a ZTX.' }),
      },
    },
  };
  Object.defineProperty(provider, 'client', {
    configurable: true,
    value: mockClient as unknown as OpenAI,
  });
  return { provider, mockClient };
}

describe('OpenAiProvider', () => {
  it('uses strict tools and JSON schema and maps usage and tool calls', async () => {
    const { provider, mockClient } = mockProvider();
    const request: ChatRequest = {
      model: 'gpt-4.1-mini',
      messages: [
        { role: 'system', content: 'Instruções.' },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Veja a foto.' },
            { type: 'image_url', url: 'https://example.test/image.jpg' },
          ],
        },
        {
          role: 'assistant',
          content: null,
          toolCalls: [
            {
              id: 'call-prev',
              name: 'get_inventory',
              arguments: '{"model":null}',
            },
          ],
        },
        {
          role: 'tool',
          toolCallId: 'call-prev',
          content: '[]',
        },
      ],
      tools: TOOL_DEFINITIONS,
      responseSchema: {
        name: 'agent_response',
        schema: AGENT_RESPONSE_SCHEMA,
      },
    };

    const result = await provider.chat(request);
    const call = mockClient.chat.completions.create.mock.calls[0]?.[0];

    expect(call).toMatchObject({
      model: 'gpt-4.1-mini',
      tool_choice: 'auto',
      parallel_tool_calls: false,
      temperature: 0.4,
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'agent_response',
          strict: true,
          schema: AGENT_RESPONSE_SCHEMA,
        },
      },
    });
    expect(call.tools).toHaveLength(6);
    expect(
      call.tools.map(
        (tool: { function: { name: string } }) => tool.function.name,
      ),
    ).toContain('send_lineup');
    expect(
      call.tools.map(
        (tool: { function: { name: string } }) => tool.function.name,
      ),
    ).toContain('describe_models');
    expect(
      call.tools.map(
        (tool: { function: { name: string } }) => tool.function.name,
      ),
    ).not.toContain('update_contact');
    expect(
      call.tools.map(
        (tool: { function: { name: string } }) => tool.function.name,
      ),
    ).not.toContain('send_catalog');
    expect(
      call.tools.every(
        (tool: { function: { strict?: boolean } }) =>
          tool.function.strict === true,
      ),
    ).toBe(true);
    expect(call.messages[1].content[1]).toEqual({
      type: 'image_url',
      image_url: { url: 'https://example.test/image.jpg' },
    });
    expect(call.messages[2].tool_calls[0].function.name).toBe('get_inventory');
    expect(result).toMatchObject({
      content: null,
      toolCalls: [
        {
          id: 'call-1',
          name: 'get_inventory',
          arguments: '{"model":null}',
        },
      ],
      usage: {
        inputTokens: 42,
        cachedInputTokens: 7,
        outputTokens: 11,
      },
      model: 'gpt-4.1-mini-2025-04-14',
    });
  });

  it('maps toolChoice none while retaining tools in the request', async () => {
    const { provider, mockClient } = mockProvider();
    const request: ChatRequest = {
      model: 'gpt-4.1-mini',
      messages: [{ role: 'system', content: 'Instruções.' }],
      tools: TOOL_DEFINITIONS,
      toolChoice: 'none',
      responseSchema: {
        name: 'agent_response',
        schema: AGENT_RESPONSE_SCHEMA,
      },
    };

    await provider.chat(request);
    const call = mockClient.chat.completions.create.mock.calls[0]?.[0];

    expect(call.tool_choice).toBe('none');
    expect(call.tools).toHaveLength(6);
  });

  it('uses low reasoning effort without temperature for GPT-5 models', async () => {
    const { provider, mockClient } = mockProvider();
    const request: ChatRequest = {
      model: 'gpt-5-mini-2025-08-07',
      messages: [{ role: 'system', content: 'Instruções.' }],
      tools: TOOL_DEFINITIONS,
      responseSchema: {
        name: 'agent_response',
        schema: AGENT_RESPONSE_SCHEMA,
      },
    };

    await provider.chat(request);
    const call = mockClient.chat.completions.create.mock.calls[0]?.[0];

    expect(call.reasoning_effort).toBe('low');
    expect(Object.hasOwn(call, 'temperature')).toBe(false);
  });

  it('uses no reasoning effort without temperature for GPT-6 models', async () => {
    const { provider, mockClient } = mockProvider();
    const request: ChatRequest = {
      model: 'gpt-6-luna',
      messages: [{ role: 'system', content: 'Instruções.' }],
      tools: TOOL_DEFINITIONS,
      temperature: 0.2,
      responseSchema: {
        name: 'agent_response',
        schema: AGENT_RESPONSE_SCHEMA,
      },
    };

    await provider.chat(request);
    const call = mockClient.chat.completions.create.mock.calls[0]?.[0];

    expect(call.reasoning_effort).toBe('none');
    expect(Object.hasOwn(call, 'temperature')).toBe(false);
  });

  it('uploads a pt-BR transcription with toFile metadata', async () => {
    const { provider, mockClient } = mockProvider();
    const request: TranscriptionRequest = {
      model: 'gpt-4o-mini-transcribe',
      audio: new Uint8Array([1, 2, 3]),
      mimeType: 'audio/ogg',
      fileName: 'audio.ogg',
      durationSeconds: 4,
    };

    const result = await provider.transcribe(request);
    const call = mockClient.audio.transcriptions.create.mock.calls[0]?.[0];

    expect(call).toMatchObject({
      model: 'gpt-4o-mini-transcribe',
      language: 'pt',
      file: { name: 'audio.ogg', type: 'audio/ogg' },
    });
    expect(result).toMatchObject({
      text: 'Olá, quero ver a ZTX.',
      model: 'gpt-4o-mini-transcribe',
      durationSeconds: 4,
    });
  });
});
