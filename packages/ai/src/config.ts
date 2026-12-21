import { OpenAiProvider } from './openai-provider.js';

export type AiModels = {
  chatModel: string;
  transcribeModel: string;
};

export type AgentVersion = 'v1' | 'v2';

export function getAiModels(env: NodeJS.ProcessEnv = process.env): AiModels {
  return {
    chatModel: env.AI_CHAT_MODEL?.trim() || 'gpt-4.1-mini',
    transcribeModel:
      env.AI_TRANSCRIBE_MODEL?.trim() || 'gpt-4o-mini-transcribe',
  };
}

export function getAgentVersion(
  env: NodeJS.ProcessEnv = process.env,
): AgentVersion {
  return env.AI_AGENT_VERSION?.trim() === 'v2' ? 'v2' : 'v1';
}

export function createOpenAiProvider(
  env: NodeJS.ProcessEnv = process.env,
  options?: { timeoutMs?: number; maxRetries?: number },
): OpenAiProvider {
  const apiKey = env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('OPENAI_API_KEY is required to construct the provider.');
  }
  return new OpenAiProvider(apiKey, options);
}
