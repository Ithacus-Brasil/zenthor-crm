import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@zenthor/db';
import { describe, expect, it, vi } from 'vitest';
import { ptBR } from '@/lib/i18n/pt-BR';
import { buildContactsQuery } from './query';

function makeQuery() {
  const query = {
    is: vi.fn(),
    not: vi.fn(),
    or: vi.fn(),
    order: vi.fn(),
  };
  query.is.mockReturnValue(query);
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

  it('excludes anonymized contacts from work pickers', () => {
    const { query, supabase } = makeQuery();

    buildContactsQuery(supabase, {
      currentUserId: '11111111-1111-4111-8111-111111111111',
      excludeAnonymized: true,
    });

    expect(query.is).toHaveBeenCalledWith('anonymized_at', null);
  });

  it('selects all structured qualification slots', () => {
    const { select, supabase } = makeQuery();

    buildContactsQuery(supabase, {
      currentUserId: '11111111-1111-4111-8111-111111111111',
    });

    expect(select).toHaveBeenCalledWith(
      expect.stringContaining(
        'in_goiania,purchase_type,payment_interest,color_interest,usage,daily_distance_km',
      ),
      { count: 'exact' },
    );
  });
});
