import { describe, expect, it } from 'vitest';
import {
  createOpenAiProvider,
  getAgentVersion,
  getAiModels,
} from '../src/config.js';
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

  it('defaults the agent version to v1 and enables v2 explicitly', () => {
    expect(getAgentVersion({})).toBe('v1');
    expect(getAgentVersion({ AI_AGENT_VERSION: 'v2' })).toBe('v2');
    expect(getAgentVersion({ AI_AGENT_VERSION: 'unknown' })).toBe('v1');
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
