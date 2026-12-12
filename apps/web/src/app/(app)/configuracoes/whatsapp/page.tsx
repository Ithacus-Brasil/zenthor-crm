import { notFound } from 'next/navigation';
import { Card } from '@/components/ui/card';
import { SettingsSubnav } from '@/components/settings/settings-subnav';
import { WhatsappConnection } from '@/components/settings/whatsapp-connection';
import { requireAccess } from '@/lib/auth/require-access';
import { ptBR } from '@/lib/i18n/pt-BR';
import { createClient } from '@/lib/supabase/server';

export default async function WhatsappSettingsPage() {
  const user = await requireAccess('/configuracoes');
  if (!user.permissions.includes('whatsapp.manage')) notFound();

  const supabase = await createClient();
  const { data: channel, error } = await supabase
    .from('channels')
    .select(
      'id, status, phone_e164, qr_code, qr_expires_at, last_connected_at, last_error',
    )
    .order('created_at')
    .limit(1)
    .maybeSingle();

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <SettingsSubnav
        activeHref="/configuracoes/whatsapp"
        permissions={user.permissions}
      />
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold text-marinho">
          {ptBR.settings.whatsapp.title}
        </h1>
        <p className="text-texto2">{ptBR.settings.whatsapp.description}</p>
      </header>
      {error || !channel ? (
        <Card className="border-alerta/20 p-4 text-sm text-alerta bg-alerta/8">
          {ptBR.settings.whatsapp.loadError}
        </Card>
      ) : (
        <WhatsappConnection
          channelId={channel.id}
          lastConnectedAt={channel.last_connected_at}
          lastError={channel.last_error}
          phone={channel.phone_e164}
          qrCode={channel.qr_code}
          qrExpiresAt={channel.qr_expires_at}
          status={channel.status}
        />
      )}
    </div>
  );
}
