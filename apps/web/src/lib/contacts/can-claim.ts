export function canClaimContact(
  permissions: string[],
  contact: { assignee_kind: string; assignee_user_id: string | null },
) {
  return (
    (permissions.includes('contacts.claim') ||
      permissions.includes('contacts.reassign')) &&
    (contact.assignee_kind === 'none' || contact.assignee_kind === 'ai') &&
    contact.assignee_user_id === null
  );
}
