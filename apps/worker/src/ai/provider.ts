import { createOpenAiProvider } from '@zenthor/ai';
import type { LlmProvider } from '@zenthor/ai';
import type { WorkerConfig } from '../config.js';

export function createAiProvider(config: WorkerConfig): LlmProvider | null {
  const apiKey = config.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;

  return createOpenAiProvider({
    OPENAI_API_KEY: apiKey,
    AI_CHAT_MODEL: config.AI_CHAT_MODEL,
    AI_TRANSCRIBE_MODEL: config.AI_TRANSCRIBE_MODEL,
  });
}
