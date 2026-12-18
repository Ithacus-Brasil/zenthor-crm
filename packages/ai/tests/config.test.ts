import { describe, expect, it } from 'vitest';
import { createOpenAiProvider, getAiModels } from '../src/config.js';
import { OpenAiProvider } from '../src/openai-provider.js';

describe('AI provider configuration', () => {
  it('uses the specified model defaults without requiring an API key', () => {
    expect(getAiModels({})).toEqual({
      chatModel: 'gpt-4.1-mini',
      transcribeModel: 'gpt-4o-mini-transcribe',
    });
    expect(
      getAiModels({
        AI_CHAT_MODEL: 'custom-chat',
        AI_TRANSCRIBE_MODEL: 'custom-transcribe',
      }),
    ).toEqual({
      chatModel: 'custom-chat',
      transcribeModel: 'custom-transcribe',
    });
  });

  it('requires OPENAI_API_KEY only when constructing the provider', () => {
    expect(() => createOpenAiProvider({})).toThrow(
      'OPENAI_API_KEY is required to construct the provider.',
    );
    expect(
      createOpenAiProvider({ OPENAI_API_KEY: 'unit-test-key' }),
    ).toBeInstanceOf(OpenAiProvider);
  });
});
