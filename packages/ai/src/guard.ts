export type AiPurpose =
  | 'reply'
  | 'transcription_auto'
  | 'transcription_on_demand'
  | 'test_reply'
  | 'follow_up';

export type AiGuardState = {
  aiEnabled: boolean;
  conversationAiPaused: boolean;
  assigneeKind: 'none' | 'ai' | 'user';
  inbox: 'sales' | 'others';
  optOut: boolean;
  isDemo: boolean;
  contactDisqualified: boolean;
  isGroup?: boolean;
};

export type GuardDecision =
  | { allowed: true }
  | {
      allowed: false;
      reason:
        | 'ai_disabled'
        | 'ai_paused'
        | 'human_assigned'
        | 'other_inbox'
        | 'opted_out'
        | 'demo_contact'
        | 'disqualified_stage';
    };

export function aiMayAct(
  purpose: AiPurpose,
  state: AiGuardState | null,
): GuardDecision {
  if (state?.contactDisqualified) {
    return { allowed: false, reason: 'disqualified_stage' };
  }
  if (state?.isDemo) return { allowed: false, reason: 'demo_contact' };
  if (purpose === 'test_reply') return { allowed: true };

  if (state === null) {
    throw new Error('Guard state is required for a live AI call.');
  }
  if (purpose === 'transcription_on_demand') return { allowed: true };

  if (!state.aiEnabled) return { allowed: false, reason: 'ai_disabled' };
  if (purpose === 'follow_up') {
    if (state.optOut) return { allowed: false, reason: 'opted_out' };
    return { allowed: true };
  }
  if (state.conversationAiPaused) {
    return { allowed: false, reason: 'ai_paused' };
  }
  if (state.assigneeKind === 'user') {
    return { allowed: false, reason: 'human_assigned' };
  }
  if (state.inbox === 'others') {
    return { allowed: false, reason: 'other_inbox' };
  }
  if (state.optOut) return { allowed: false, reason: 'opted_out' };

  return { allowed: true };
}
