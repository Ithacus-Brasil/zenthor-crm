import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const { data, error } = await supabase
    .from('channels_public')
    .select('status, last_connected_at')
    .order('id')
    .limit(1)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  }

  return NextResponse.json(
    {
      status: data?.status ?? 'disconnected',
      lastConnectedAt: data?.last_connected_at ?? null,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
