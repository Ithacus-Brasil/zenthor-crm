import type { Database } from '@zenthor/db';
import type { ContactEditInput, ContactOriginalValues } from './schemas';

type ContactUpdates = Pick<
  Database['public']['Tables']['contacts']['Update'],
  | 'name'
  | 'phone_e164'
  | 'city'
  | 'model_interest_id'
  | 'source_type'
  | 'source_detail_id'
  | 'notes'
  | 'opt_out'
>;

export function diffContactUpdates(
  original: ContactOriginalValues,
  submitted: ContactEditInput,
): ContactUpdates {
  const updates: ContactUpdates = {};

  if (original.name !== submitted.name) updates.name = submitted.name;
  if (original.phone_e164 !== submitted.phone) {
    updates.phone_e164 = submitted.phone;
  }
  if (original.city !== submitted.city) updates.city = submitted.city;
  if (original.model_interest_id !== submitted.model_interest_id) {
    updates.model_interest_id = submitted.model_interest_id;
  }
  if (original.source_type !== submitted.source_type) {
    updates.source_type = submitted.source_type;
  }
  if (original.source_detail_id !== submitted.source_detail_id) {
    updates.source_detail_id = submitted.source_detail_id;
  }
  if (original.notes !== submitted.notes) updates.notes = submitted.notes;
  if (original.opt_out !== submitted.opt_out) {
    updates.opt_out = submitted.opt_out;
  }

  return updates;
}
