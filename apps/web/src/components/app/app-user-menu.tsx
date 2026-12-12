'use client';

import { Bell, KeyRound, LogOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { signOutAction } from '@/app/actions';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import type { CurrentUser } from '@/lib/auth/current-user';
import { ptBR } from '@/lib/i18n/pt-BR';
import { ChangePasswordModal } from './change-password-modal';

type AppUserMenuProps = {
  user: CurrentUser;
};

export function AppUserMenu({ user }: AppUserMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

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
        <Avatar name={user.fullName || user.email} size={36} />
      </button>
      {isOpen ? (
        <div
          aria-label={ptBR.shell.accountMenu}
          className="absolute bottom-0 left-full z-50 ml-3 w-64 rounded-card border border-fio bg-branco p-2 shadow-floating"
          id="user-menu"
          role="menu"
        >
          <div className="border-b border-fio px-3 py-2">
            <p className="truncate text-sm font-semibold text-marinho">
              {user.fullName || user.email}
            </p>
            <p className="truncate text-xs text-texto2">{user.roleName}</p>
          </div>
          <div className="space-y-1 py-2">
            <Button
              className="h-10 w-full justify-start px-3 text-sm"
              onClick={() => {
                setIsOpen(false);
                setIsPasswordModalOpen(true);
              }}
              role="menuitem"
              type="button"
              variant="ghost"
            >
              <KeyRound aria-hidden="true" size={16} strokeWidth={2} />
              {ptBR.shell.changePassword}
            </Button>
            <Button
              className="h-10 w-full justify-start px-3 text-sm"
              onClick={() => setIsOpen(false)}
              role="menuitem"
              type="button"
              variant="ghost"
            >
              <Bell aria-hidden="true" size={16} strokeWidth={2} />
              {ptBR.shell.notifications}
            </Button>
            <form action={signOutAction}>
              <Button
                className="h-10 w-full justify-start px-3 text-sm"
                onClick={() => setIsOpen(false)}
                role="menuitem"
                type="submit"
                variant="ghost"
              >
                <LogOut aria-hidden="true" size={16} strokeWidth={2} />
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
        />
      ) : null}
    </div>
  );
}
