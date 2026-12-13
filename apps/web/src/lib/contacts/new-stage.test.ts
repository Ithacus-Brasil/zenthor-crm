import { describe, expect, it } from 'vitest';
import { selectNewContactStage } from './new-stage';

const stages = [
  { id: 'new', system_kind: 'new_lead' },
  { id: 'qualified', system_kind: 'qualified' },
  { id: 'won', system_kind: 'won' },
  { id: 'lost', system_kind: 'lost' },
];

describe('selectNewContactStage', () => {
  it('selects an active non-terminal etapa preset', () => {
    expect(selectNewContactStage(stages, 'qualified')?.id).toBe('qualified');
    expect(selectNewContactStage(stages, ['qualified', 'new'])?.id).toBe(
      'qualified',
    );
  });

  it('ignores terminal or inactive presets and falls back to new lead', () => {
    expect(selectNewContactStage(stages, 'won')?.id).toBe('new');
    expect(selectNewContactStage(stages, 'missing')?.id).toBe('new');
    expect(
      selectNewContactStage(
        stages.filter(({ id }) => id !== 'new'),
        'missing',
      ),
    ).toBeNull();
  });
});
