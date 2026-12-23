import { describe, expect, it } from 'vitest';
import { canClaimContact } from './can-claim';

const unassignedContact = {
  assignee_kind: 'none',
  assignee_user_id: null,
};

describe('canClaimContact', () => {
  it('allows a user with contacts.claim to claim an unassigned contact', () => {
    expect(canClaimContact(['contacts.claim'], unassignedContact)).toBe(true);
  });

  it('allows a user with contacts.reassign to claim an unassigned contact', () => {
    expect(canClaimContact(['contacts.reassign'], unassignedContact)).toBe(
      true,
    );
  });

  it('allows a user with contacts.claim to claim an unassigned AI contact', () => {
    expect(
      canClaimContact(['contacts.claim'], {
        assignee_kind: 'ai',
        assignee_user_id: null,
      }),
    ).toBe(true);
  });

  it('does not grant claim access based on a built-in role', () => {
    expect(canClaimContact([], unassignedContact)).toBe(false);
  });

  it('does not claim a contact that is already assigned', () => {
    expect(
      canClaimContact(['contacts.claim'], {
        assignee_kind: 'user',
        assignee_user_id: 'user-1',
      }),
    ).toBe(false);
  });
});
