import { Button } from '@/components/ui/button';
import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { signOutAction } from './actions';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login?next=%2F');
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name, role_key, active')
    .eq('id', user.id)
    .maybeSingle();

  if (!profile?.active) {
    await supabase.auth.signOut();
    redirect('/login?error=inactive');
  }

  const { data: role } = await supabase
    .from('roles')
    .select('name_pt')
    .eq('key', profile.role_key)
    .maybeSingle();

  return (
    <main className="flex min-h-screen items-center justify-center p-8">
      <section className="flex w-full max-w-lg flex-col gap-4 rounded-xl border border-neutral-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold">Olá, {profile.full_name}</h1>
        <p className="text-neutral-600">{role?.name_pt ?? 'Usuário'}</p>
        <form action={signOutAction}>
          <Button type="submit" variant="outline">
            Sair
          </Button>
        </form>
      </section>
    </main>
  );
}
