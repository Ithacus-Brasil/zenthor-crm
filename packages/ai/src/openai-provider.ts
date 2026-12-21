import OpenAI, { toFile } from 'openai';
import type {
  ChatMessage,
  ChatRequest,
  ChatResult,
  LlmProvider,
  TranscriptionRequest,
  TranscriptionResult,
} from './provider.js';

type OpenAiProviderOptions = {
  timeoutMs?: number;
  maxRetries?: number;
};

const gpt6ReasoningEffort = 'none' as unknown as NonNullable<
  OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming['reasoning_effort']
>;

function mapMessage(
  message: ChatMessage,
): OpenAI.Chat.Completions.ChatCompletionMessageParam {
  if (message.role === 'assistant') {
    return {
      role: 'assistant',
      content: message.content,
      ...(message.toolCalls
        ? {
            tool_calls: message.toolCalls.map((toolCall) => ({
              id: toolCall.id,
              type: 'function',
              function: {
                name: toolCall.name,
                arguments: toolCall.arguments,
              },
            })),
          }
        : {}),
    } as OpenAI.Chat.Completions.ChatCompletionAssistantMessageParam;
  }

  if (message.role === 'tool') {
    return {
      role: 'tool',
      tool_call_id: message.toolCallId,
      content: message.content,
    };
  }

  const content =
    typeof message.content === 'string'
      ? message.content
      : message.content.map((part) =>
          part.type === 'text'
            ? { type: 'text', text: part.text }
            : {
                type: 'image_url',
                image_url: { url: part.url },
              },
        );

  return {
    role: message.role,
    content,
  } as OpenAI.Chat.Completions.ChatCompletionMessageParam;
}

export class OpenAiProvider implements LlmProvider {
  private readonly client: OpenAI;

  constructor(
    apiKey: string,
    { timeoutMs = 30_000, maxRetries = 2 }: OpenAiProviderOptions = {},
  ) {
    this.client = new OpenAI({ apiKey, timeout: timeoutMs, maxRetries });
  }

  async chat(req: ChatRequest): Promise<ChatResult> {
    const startedAt = Date.now();
    const isGpt6 = /^gpt-6/.test(req.model);
    const isGpt5 = /^gpt-5/.test(req.model);
    const response = await this.client.chat.completions.create({
      model: req.model,
      messages: req.messages.map(mapMessage),
      tools: req.tools.map((tool) => ({
        type: 'function',
        function: {
          name: tool.name,
          description: tool.description,
          parameters: tool.parameters,
          strict: true,
        },
      })),
      tool_choice: req.toolChoice ?? 'auto',
      parallel_tool_calls: false,
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: req.responseSchema.name,
          schema: req.responseSchema.schema,
          strict: true,
        },
      },
      ...(isGpt6
        ? { reasoning_effort: gpt6ReasoningEffort }
        : isGpt5
          ? { reasoning_effort: 'low' as const }
          : { temperature: req.temperature ?? 0.4 }),
    });
    const choice = response.choices[0];
    if (!choice) {
      throw new Error('OpenAI returned no chat completion choices.');
    }

    return {
      content: choice.message.content,
      toolCalls:
        choice.message.tool_calls?.flatMap((toolCall) =>
          toolCall.type === 'function'
            ? [
                {
                  id: toolCall.id,
                  name: toolCall.function.name,
                  arguments: toolCall.function.arguments,
                },
              ]
            : [],
        ) ?? [],
      usage: {
        inputTokens: response.usage?.prompt_tokens ?? 0,
        cachedInputTokens:
          response.usage?.prompt_tokens_details?.cached_tokens ?? 0,
        outputTokens: response.usage?.completion_tokens ?? 0,
      },
      model: response.model,
      latencyMs: Date.now() - startedAt,
    };
  }

  async transcribe(req: TranscriptionRequest): Promise<TranscriptionResult> {
    const startedAt = Date.now();
    const file = await toFile(req.audio, req.fileName, {
      type: req.mimeType,
    });
    const response = await this.client.audio.transcriptions.create({
      model: req.model,
      file,
      language: 'pt',
    });

    return {
      text: response.text,
      model: req.model,
      latencyMs: Date.now() - startedAt,
      durationSeconds: req.durationSeconds,
    };
  }
}
