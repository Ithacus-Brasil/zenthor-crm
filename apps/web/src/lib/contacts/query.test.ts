import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@zenthor/db';
import { describe, expect, it, vi } from 'vitest';
import { ptBR } from '@/lib/i18n/pt-BR';
import { buildContactsQuery } from './query';

function makeQuery() {
  const query = {
    not: vi.fn(),
    or: vi.fn(),
    order: vi.fn(),
  };
  query.not.mockReturnValue(query);
  query.or.mockReturnValue(query);
  query.order.mockReturnValue(query);
  const select = vi.fn(() => query);
  const from = vi.fn(() => ({ select }));
  return {
    query,
    select,
    supabase: { from } as unknown as SupabaseClient<Database>,
  };
}

describe('buildContactsQuery', () => {
  it('finds anonymized contacts by their display label', () => {
    const { query, supabase } = makeQuery();

    buildContactsQuery(supabase, {
      q: ptBR.contacts.anonymize.label,
      currentUserId: '11111111-1111-4111-8111-111111111111',
    });

    expect(query.not).toHaveBeenCalledWith('anonymized_at', 'is', null);
    expect(query.or).not.toHaveBeenCalled();
  });

  it('keeps ordinary name and phone searching unchanged', () => {
    const { query, supabase } = makeQuery();

    buildContactsQuery(supabase, {
      q: 'Mariana',
      currentUserId: '11111111-1111-4111-8111-111111111111',
    });

    expect(query.or).toHaveBeenCalledWith(
      expect.stringContaining('name.ilike.'),
    );
    expect(query.not).not.toHaveBeenCalled();
  });
});
