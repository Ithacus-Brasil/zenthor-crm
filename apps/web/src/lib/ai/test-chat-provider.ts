import 'server-only';

import { OpenAiProvider } from '@zenthor/ai';
import type { LlmProvider } from '@zenthor/ai';

export function createTestChatProvider(): LlmProvider | null {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  return apiKey ? new OpenAiProvider(apiKey) : null;
}
