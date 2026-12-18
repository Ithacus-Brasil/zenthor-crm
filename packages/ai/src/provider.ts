export type JsonSchema = Record<string, unknown>;

export type ChatContentPart =
  { type: 'text'; text: string } | { type: 'image_url'; url: string };

export type ToolCall = { id: string; name: string; arguments: string };

export type ChatMessage =
  | { role: 'system' | 'user'; content: string | ChatContentPart[] }
  | { role: 'assistant'; content: string | null; toolCalls?: ToolCall[] }
  | { role: 'tool'; toolCallId: string; content: string };

export type ToolDefinition = {
  name: string;
  description: string;
  parameters: JsonSchema;
};

export type ChatRequest = {
  model: string;
  messages: ChatMessage[];
  tools: ToolDefinition[];
  toolChoice?: 'auto' | 'none';
  responseSchema: { name: string; schema: JsonSchema };
  temperature?: number;
};

export type TokenUsage = {
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
};

export type ChatResult = {
  content: string | null;
  toolCalls: ToolCall[];
  usage: TokenUsage;
  model: string;
  latencyMs: number;
};

export type TranscriptionRequest = {
  model: string;
  audio: Uint8Array;
  mimeType: string;
  fileName: string;
  durationSeconds: number | null;
};

export type TranscriptionResult = {
  text: string;
  model: string;
  latencyMs: number;
  durationSeconds: number | null;
};

export interface LlmProvider {
  chat(req: ChatRequest): Promise<ChatResult>;
  transcribe(req: TranscriptionRequest): Promise<TranscriptionResult>;
}
