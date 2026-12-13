import type {
  ChatRequest,
  ChatResult,
  LlmProvider,
  TranscriptionRequest,
  TranscriptionResult,
} from './provider.js';

export type ScriptedChatStep =
  ChatResult | ((request: ChatRequest) => ChatResult) | Error;

export function fakeTranscription(
  request: TranscriptionRequest,
  text = 'Transcrição de teste',
): TranscriptionResult {
  return {
    text,
    model: request.model,
    latencyMs: 0,
    durationSeconds: request.durationSeconds,
  };
}

export class ScriptedLlmProvider implements LlmProvider {
  readonly requests: ChatRequest[] = [];
  readonly transcriptionRequests: TranscriptionRequest[] = [];

  constructor(private readonly steps: ScriptedChatStep[]) {}

  async chat(request: ChatRequest): Promise<ChatResult> {
    this.requests.push(structuredClone(request));
    const step = this.steps.shift();
    if (!step) throw new Error('No scripted chat result remains.');
    if (step instanceof Error) throw step;
    return typeof step === 'function' ? step(request) : structuredClone(step);
  }

  async transcribe(
    request: TranscriptionRequest,
  ): Promise<TranscriptionResult> {
    this.transcriptionRequests.push(structuredClone(request));
    return fakeTranscription(request);
  }
}
