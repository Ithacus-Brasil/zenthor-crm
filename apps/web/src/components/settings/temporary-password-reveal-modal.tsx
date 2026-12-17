'use client';

import { useRef } from 'react';
import type { RefObject } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';

type TemporaryPasswordRevealModalProps = {
  name: string;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  password: string;
  returnFocusRef?: RefObject<HTMLElement | null>;
};

export function TemporaryPasswordRevealModal({
  name,
  onOpenChange,
  open,
  password,
  returnFocusRef,
}: TemporaryPasswordRevealModalProps) {
  const passwordInputRef = useRef<HTMLInputElement | null>(null);

  async function copyPassword() {
    try {
      await navigator.clipboard.writeText(password);
      notify.success(ptBR.settings.users.copiedPassword);
    } catch {
      passwordInputRef.current?.select();
    }
  }

  return (
    <Modal
      hideFooter
      onOpenChange={onOpenChange}
      open={open}
      returnFocusRef={returnFocusRef}
      title={ptBR.settings.users.temporaryPasswordTitle(name)}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Input
            aria-label={ptBR.settings.users.temporaryPassword}
            className="min-w-56 flex-1 font-mono"
            readOnly
            ref={passwordInputRef}
            value={password}
          />
          <Button onClick={copyPassword} type="button" variant="secondary">
            {ptBR.settings.users.copyPassword}
          </Button>
        </div>
        <p className="text-meta">
          {ptBR.settings.users.temporaryPasswordInstructions}
        </p>
        <div className="flex justify-end">
          <Button onClick={() => onOpenChange(false)} type="button">
            {ptBR.settings.users.complete}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
