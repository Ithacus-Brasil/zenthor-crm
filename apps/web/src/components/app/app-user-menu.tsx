'use client';

import { CheckCheck, CircleAlert, KeyRound, LogOut } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { signOutAction } from '@/app/actions';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import type { CurrentUser } from '@/lib/auth/current-user';
import { ptBR } from '@/lib/i18n/pt-BR';
import { useQualifiedLeadSound } from '@/lib/notifications/use-qualified-lead-sound';
import { createClient } from '@/lib/supabase/client';
import {
  parseNotificationItem,
  type NotificationItem,
} from '@/lib/notifications/types';
import { formatNotificationTime } from '@/lib/notifications/relative-time';
import { ChangePasswordModal } from './change-password-modal';

type AppUserMenuProps = {
  initialNotifications?: NotificationItem[];
  initialUnreadCount?: number;
  qualifiedStageId?: string | null;
  user: CurrentUser;
};

export function AppUserMenu({
  initialNotifications = [],
  initialUnreadCount = 0,
  qualifiedStageId = null,
  user,
}: AppUserMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [notifications, setNotifications] = useState(initialNotifications);
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const seenNotificationIds = useRef(
    new Set(initialNotifications.map(({ id }) => id)),
  );
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const fullName = user.fullName.trim();

  useQualifiedLeadSound(user.id, qualifiedStageId);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (
        !isPasswordModalOpen &&
        !menuRef.current?.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isPasswordModalOpen) {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isPasswordModalOpen]);

  useEffect(() => {
    const channel = supabase
      .channel(`notifications:${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          const notification = parseNotificationItem(payload.new);
          if (!notification) return;
          if (seenNotificationIds.current.has(notification.id)) return;
          seenNotificationIds.current.add(notification.id);
          setNotifications((current) => [notification, ...current].slice(0, 8));
          setUnreadCount((count) => count + 1);
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [supabase, user.id]);

  async function markNotificationRead(notification: NotificationItem) {
    if (notification.read_at === null) {
      const { error } = await supabase.rpc('mark_notifications_read', {
        p_ids: [notification.id],
      });
      if (!error) {
        const readAt = new Date().toISOString();
        setNotifications((current) =>
          current.map((item) =>
            item.id === notification.id ? { ...item, read_at: readAt } : item,
          ),
        );
        setUnreadCount((count) => Math.max(0, count - 1));
      }
    }

    setIsOpen(false);
    if (notification.link) router.push(notification.link);
  }

  async function markAllNotificationsRead() {
    const { error } = await supabase.rpc('mark_notifications_read');
    if (error) return;

    const readAt = new Date().toISOString();
    setNotifications((current) =>
      current.map((notification) => ({ ...notification, read_at: readAt })),
    );
    setUnreadCount(0);
  }

  return (
    <div className="relative" ref={menuRef}>
      <button
        aria-expanded={isOpen}
        aria-haspopup="menu"
        aria-controls={isOpen ? 'user-menu' : undefined}
        aria-label={ptBR.shell.accountMenu}
        className="flex size-10 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-branco"
        onClick={() => setIsOpen((open) => !open)}
        ref={triggerRef}
        type="button"
      >
        <span className="relative inline-flex">
          <Avatar name={fullName || user.email} size={36} tone="sidebar" />
          {unreadCount > 0 ? (
            <span
              aria-label={ptBR.shell.unreadNotifications}
              className="absolute right-0 top-0 size-2.5 rounded-full bg-alerta ring-2 ring-marinho"
              role="status"
            />
          ) : null}
        </span>
      </button>
      {isOpen ? (
        <div
          aria-label={ptBR.shell.accountMenu}
          className="absolute bottom-0 left-full z-50 ml-3 w-gallery-panel max-w-user-menu-viewport max-h-dialog-viewport overflow-y-auto rounded-card border border-fio bg-branco shadow-floating"
          id="user-menu"
          role="menu"
        >
          <div className="border-b border-fio px-4 py-3">
            {fullName ? (
              <p className="truncate text-body font-semibold text-marinho">
                {fullName}
              </p>
            ) : null}
            <p className="truncate text-meta text-texto2" title={user.email}>
              {user.email}
            </p>
            <p className="text-meta text-texto2">{user.roleName}</p>
          </div>
          <section
            aria-label={ptBR.shell.notifications}
            className="border-b border-fio px-2 py-3"
          >
            <div className="flex items-center justify-between gap-3 px-2 pb-2">
              <h2 className="text-body font-semibold text-marinho">
                {ptBR.shell.notifications}
              </h2>
              {unreadCount > 0 ? (
                <span className="rounded-full bg-fundo px-2 py-0.5 text-meta font-medium text-texto2">
                  {unreadCount}
                </span>
              ) : null}
            </div>
            {notifications.length === 0 ? (
              <p className="px-2 py-4 text-center text-body text-texto2">
                {ptBR.shell.emptyNotifications}
              </p>
            ) : (
              <ul className="max-h-64 space-y-1 overflow-y-auto">
                {notifications.map((notification) => (
                  <li key={notification.id}>
                    <button
                      className="flex w-full items-start gap-3 rounded-control px-2 py-2 text-left hover:bg-fundo focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marinho"
                      onClick={() => void markNotificationRead(notification)}
                      role="menuitem"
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
                          className={`block truncate text-body text-marinho ${
                            notification.read_at === null
                              ? 'font-semibold'
                              : 'font-medium'
                          }`}
                        >
                          {notification.title}
                        </span>
                        <span className="mt-0.5 block line-clamp-2 text-meta text-texto2">
                          {notification.body}
                        </span>
                        <time
                          className="mt-1 block text-meta text-texto2"
                          dateTime={notification.created_at}
                        >
                          {formatNotificationTime(notification.created_at)}
                        </time>
                      </span>
                      {notification.read_at === null ? (
                        <span
                          aria-hidden="true"
                          className="mt-1.5 size-2 shrink-0 rounded-full bg-alerta"
                        />
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <Button
              className="mt-2 h-9 w-full justify-start px-2 text-body"
              disabled={unreadCount === 0}
              onClick={() => void markAllNotificationsRead()}
              role="menuitem"
              type="button"
              variant="ghost"
              iconLeft={CheckCheck}
            >
              {ptBR.shell.markAllNotificationsRead}
            </Button>
          </section>
          <div className="p-2">
            <Button
              className="h-9 w-full justify-start px-2 text-body"
              onClick={() => {
                setIsOpen(false);
                setIsPasswordModalOpen(true);
              }}
              role="menuitem"
              type="button"
              variant="ghost"
              iconLeft={KeyRound}
            >
              {ptBR.shell.changePassword}
            </Button>
            <div
              aria-orientation="horizontal"
              className="my-1 border-t border-fio"
              role="separator"
            />
            <form action={signOutAction}>
              <Button
                className="h-9 w-full justify-start px-2 text-body"
                role="menuitem"
                type="submit"
                variant="ghost"
                iconLeft={LogOut}
              >
                {ptBR.shell.signOut}
              </Button>
            </form>
          </div>
        </div>
      ) : null}
      {isPasswordModalOpen ? (
        <ChangePasswordModal
          onOpenChange={setIsPasswordModalOpen}
          open={isPasswordModalOpen}
          returnFocusRef={triggerRef}
        />
      ) : null}
    </div>
  );
}
