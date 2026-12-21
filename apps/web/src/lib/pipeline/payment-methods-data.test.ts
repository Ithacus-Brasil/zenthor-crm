import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@zenthor/db';
import { describe, expect, it, vi } from 'vitest';
import { loadPipelinePaymentMethods } from './page-data';

describe('loadPipelinePaymentMethods', () => {
  it('loads enabled methods in their configured order', async () => {
    const methods = [
      {
        key: 'wire',
        label: 'Transferência',
        requires_down_payment: false,
        allows_installments: false,
      },
    ];
    const query = {
      eq: vi.fn(),
      order: vi.fn().mockResolvedValue({ data: methods, error: null }),
      select: vi.fn(),
    };
    query.select.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    const supabase = {
      from: vi.fn(() => query),
    } as unknown as SupabaseClient<Database>;

    await expect(loadPipelinePaymentMethods(supabase)).resolves.toEqual(
      methods,
    );
    expect(supabase.from).toHaveBeenCalledWith('payment_methods');
    expect(query.eq).toHaveBeenCalledWith('enabled', true);
    expect(query.order).toHaveBeenCalledWith('position');
  });
});
