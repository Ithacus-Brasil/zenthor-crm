'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  CheckCheck,
  ChevronRight,
  CircleAlert,
  KeyRound,
  LogOut,
  Menu,
  type LucideIcon,
} from 'lucide-react';
import { signOutAction } from '@/app/actions';
import { Avatar } from '@/components/ui/avatar';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { ptBR } from '@/lib/i18n/pt-BR';
import { visibleNavItems, type NavItem } from '@/lib/navigation';
import { formatNotificationTime } from '@/lib/notifications/relative-time';
import type { NotificationItem } from '@/lib/notifications/types';
import { cn } from '@/lib/utils';
import { useAccountMenu } from './account-menu-context';
import { ChangePasswordModal } from './change-password-modal';

/** The four screens a seller opens most; everything else lives in "Mais". */
export const MOBILE_PRIMARY_HREFS = [
  '/conversas',
  '/pipeline',
  '/contatos',
  '/agenda',
] as const;

function isActivePath(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

type TabProps = {
  active: boolean;
  icon: LucideIcon;
  label: string;
};

function TabContent({ active, icon: Icon, label }: TabProps) {
  return (
    <>
      <Icon aria-hidden="true" size={22} strokeWidth={active ? 2.1 : 1.75} />
      <span className={cn('text-nav', active && 'font-semibold')}>{label}</span>
    </>
  );
}

const tabClassName =
  'relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 pt-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-marinho';

/**
 * Phone-only navigation (below md). The desktop sidebar is hidden there, so
 * this bar carries the four main screens plus "Mais", a bottom sheet with
 * the other screens, notifications, password change and sign out.
 */
export function MobileTabBar() {
  const pathname = usePathname();
  const { user, unreadCount } = useAccountMenu();
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const moreButtonRef = useRef<HTMLButtonElement>(null);

  const items = visibleNavItems(user.permissions);
  const primaryItems = MOBILE_PRIMARY_HREFS.flatMap((href) => {
    const item = items.find((candidate) => candidate.href === href);
    return item ? [item] : [];
  });
  const moreItems = items.filter(
    ({ href }) =>
      !MOBILE_PRIMARY_HREFS.includes(
        href as (typeof MOBILE_PRIMARY_HREFS)[number],
      ),
  );
  const moreActive = moreItems.some(({ href }) => isActivePath(pathname, href));

  useEffect(() => {
    setIsMoreOpen(false);
  }, [pathname]);

  // An open conversation (/conversas/<id>) uses the whole phone screen.
  if (/^\/conversas\/[^/]+/.test(pathname)) return null;

  return (
    <>
      <nav
        aria-label={ptBR.shell.primaryNavigation}
        className="mobile-tabbar fixed inset-x-0 bottom-0 z-30 flex border-t border-fio bg-branco md:hidden"
        data-slot="mobile-tab-bar"
      >
        {primaryItems.map((item) => {
          const active = isActivePath(pathname, item.href);

          return (
            <Link
              aria-current={active ? 'page' : undefined}
              className={cn(
                tabClassName,
                active ? 'text-marinho' : 'text-texto2',
              )}
              href={item.href}
              key={item.href}
            >
              <TabContent active={active} icon={item.icon} label={item.label} />
            </Link>
          );
        })}
        <button
          aria-expanded={isMoreOpen}
          aria-haspopup="dialog"
          className={cn(
            tabClassName,
            moreActive || isMoreOpen ? 'text-marinho' : 'text-texto2',
          )}
          onClick={() => setIsMoreOpen(true)}
          ref={moreButtonRef}
          type="button"
        >
          <TabContent
            active={moreActive || isMoreOpen}
            icon={Menu}
            label={ptBR.shell.more}
          />
          {unreadCount > 0 ? (
            <span
              aria-label={ptBR.shell.unreadNotifications}
              className="absolute left-1/2 top-1.5 ml-2 size-2.5 rounded-full bg-alerta ring-2 ring-branco"
              role="status"
            />
          ) : null}
        </button>
      </nav>
      <MobileMoreSheet
        items={moreItems}
        onChangePassword={() => {
          setIsMoreOpen(false);
          setIsPasswordModalOpen(true);
        }}
        onOpenChange={setIsMoreOpen}
        open={isMoreOpen}
        pathname={pathname}
      />
      {isPasswordModalOpen ? (
        <ChangePasswordModal
          onOpenChange={setIsPasswordModalOpen}
          open={isPasswordModalOpen}
          returnFocusRef={moreButtonRef}
        />
      ) : null}
    </>
  );
}

type MobileMoreSheetProps = {
  items: NavItem[];
  onChangePassword: () => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  pathname: string;
};

const rowClassName =
  'flex min-h-11 w-full items-center gap-3 px-4 py-2.5 text-left text-body text-marinho hover:bg-linha-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-marinho';

function MobileMoreSheet({
  items,
  onChangePassword,
  onOpenChange,
  open,
  pathname,
}: MobileMoreSheetProps) {
  const router = useRouter();
  const {
    markAllNotificationsRead,
    markNotificationRead,
    notifications,
    unreadCount,
    user,
  } = useAccountMenu();
  const fullName = user.fullName.trim();

  async function openNotification(notification: NotificationItem) {
    await markNotificationRead(notification);
    onOpenChange(false);
    if (notification.link) router.push(notification.link);
  }

  return (
    <Sheet onOpenChange={onOpenChange} open={open}>
      <SheetContent
        aria-describedby={undefined}
        className="max-h-mobile-sheet mobile-sheet-safe-bottom flex flex-col overflow-hidden rounded-t-modal border-fio bg-fundo md:hidden"
        closeLabel={ptBR.shell.closeMenu}
        side="bottom"
      >
        <SheetTitle className="sr-only">{ptBR.shell.moreMenu}</SheetTitle>
        <div
          aria-hidden="true"
          className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-fio"
        />
        <div className="flex shrink-0 items-center gap-3 px-4 pt-3 pb-3 pr-12">
          <Avatar name={fullName || user.email} size={40} />
          <div className="min-w-0">
            <p className="truncate text-body font-semibold text-marinho">
              {fullName || user.email}
            </p>
            <p className="truncate text-meta">{user.roleName}</p>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 pb-2">
          {items.length > 0 ? (
            <section aria-label={ptBR.shell.moreScreens}>
              <ul className="overflow-hidden rounded-card border border-fio bg-branco">
                {items.map(({ href, icon: Icon, label }, index) => {
                  const active = isActivePath(pathname, href);

                  return (
                    <li
                      className={cn(index > 0 && 'border-t border-fundo')}
                      key={href}
                    >
                      <Link
                        aria-current={active ? 'page' : undefined}
                        className={cn(rowClassName, active && 'font-semibold')}
                        href={href}
                        onClick={() => onOpenChange(false)}
                      >
                        <Icon
                          aria-hidden="true"
                          className="shrink-0"
                          size={20}
                          strokeWidth={1.75}
                        />
                        <span className="min-w-0 flex-1 truncate">{label}</span>
                        <ChevronRight
                          aria-hidden="true"
                          className="shrink-0 text-texto2"
                          size={16}
                        />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          <section aria-labelledby="mobile-notifications-title">
            <div className="flex items-center justify-between gap-3 px-1 pb-1.5">
              <h2
                className="text-caption font-semibold uppercase"
                id="mobile-notifications-title"
              >
                {ptBR.shell.notifications}
                {unreadCount > 0 ? ` (${unreadCount})` : ''}
              </h2>
              {unreadCount > 0 ? (
                <button
                  className="inline-flex items-center gap-1 rounded-control px-1 py-0.5 text-caption font-semibold text-marinho focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marinho"
                  onClick={() => void markAllNotificationsRead()}
                  type="button"
                >
                  <CheckCheck aria-hidden="true" size={14} />
                  {ptBR.shell.markAllNotificationsRead}
                </button>
              ) : null}
            </div>
            <div className="overflow-hidden rounded-card border border-fio bg-branco">
              {notifications.length === 0 ? (
                <p className="px-4 py-3 text-center text-body text-texto2">
                  {ptBR.shell.emptyNotifications}
                </p>
              ) : (
                <ul>
                  {notifications.map((notification, index) => (
                    <li
                      className={cn(index > 0 && 'border-t border-fundo')}
                      key={notification.id}
                    >
                      <button
                        className="flex w-full items-start gap-3 px-4 py-2.5 text-left hover:bg-linha-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-marinho"
                        onClick={() => void openNotification(notification)}
                        type="button"
                      >
                        {notification.type === 'whatsapp_down' ||
                        notification.type === 'worker_down' ? (
                          <CircleAlert
                            aria-hidden="true"
                            className="mt-0.5 shrink-0 text-alerta"
                            size={16}
                            strokeWidth={2}
                          />
                        ) : null}
                        <span className="min-w-0 flex-1">
                          <span
                            className={cn(
                              'block truncate text-body text-marinho',
                              notification.read_at === null
                                ? 'font-semibold'
                                : 'font-medium',
                            )}
                          >
                            {notification.title}
                          </span>
                          <span className="block line-clamp-2 text-meta">
                            {notification.body}
                          </span>
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-1">
                          <time
                            className="text-meta"
                            dateTime={notification.created_at}
                          >
                            {formatNotificationTime(notification.created_at)}
                          </time>
                          {notification.read_at === null ? (
                            <span
                              aria-hidden="true"
                              className="size-2 rounded-full bg-alerta"
                            />
                          ) : null}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section aria-label={ptBR.shell.account}>
            <div className="overflow-hidden rounded-card border border-fio bg-branco">
              <button
                className={rowClassName}
                onClick={onChangePassword}
                type="button"
              >
                <KeyRound
                  aria-hidden="true"
                  className="shrink-0"
                  size={20}
                  strokeWidth={1.75}
                />
                {ptBR.shell.changePassword}
              </button>
              <form action={signOutAction} className="border-t border-fundo">
                <button className={rowClassName} type="submit">
                  <LogOut
                    aria-hidden="true"
                    className="shrink-0"
                    size={20}
                    strokeWidth={1.75}
                  />
                  {ptBR.shell.signOut}
                </button>
              </form>
            </div>
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}
