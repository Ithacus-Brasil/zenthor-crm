import Link from 'next/link';
import { AppSidebar } from '@/components/app/app-sidebar';
import { BrandSymbol } from '@/components/app/brand-symbol';
import { NotFoundContent } from '@/components/app/not-found-content';
import { WhatsappDisconnectedBanner } from '@/components/app/whatsapp-disconnected-banner';
import { getOptionalCurrentUser } from '@/lib/auth/current-user';
import { loadAppShellData } from '@/lib/app-shell-data';
import { ptBR } from '@/lib/i18n/pt-BR';

export const dynamic = 'force-dynamic';

export default async function NotFound() {
  const user = await getOptionalCurrentUser();

  if (!user) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center bg-fundo p-6">
        <BrandSymbol height={53} variant="color" width={56} />
        <NotFoundContent
          action={
            <Link
              className="text-sm font-medium text-marinho underline"
              href="/login"
            >
              {ptBR.notFound.loginLink}
            </Link>
          }
        />
      </main>
    );
  }

  const {
    initialNotifications,
    initialUnreadCount,
    initialWhatsAppStatus,
    qualifiedStageId,
  } = await loadAppShellData(user);

  return (
    <div className="flex min-h-dvh min-w-0 bg-fundo">
      <AppSidebar
        initialNotifications={initialNotifications}
        initialUnreadCount={initialUnreadCount}
        qualifiedStageId={qualifiedStageId}
        user={user}
      />
      <main className="flex min-w-0 flex-1 flex-col bg-fundo">
        <WhatsappDisconnectedBanner
          canManageWhatsapp={user.permissions.includes('whatsapp.manage')}
          initialStatus={initialWhatsAppStatus}
        />
        <div className="flex flex-1 items-center justify-center p-6">
          <div className="w-full rounded-card border border-fio bg-branco">
            <NotFoundContent />
          </div>
        </div>
      </main>
    </div>
  );
}
