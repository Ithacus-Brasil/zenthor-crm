import type { Database } from '@zenthor/db';

type StageSystemKind = Database['public']['Enums']['stage_system_kind'];

export function isTerminalPipelineStage(
  systemKind: StageSystemKind | null | undefined,
) {
  return systemKind === 'won' || systemKind === 'lost';
}
