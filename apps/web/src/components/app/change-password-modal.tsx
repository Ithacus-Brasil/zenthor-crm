'use client';

import { useActionState, useRef } from 'react';
import {
  changePasswordAction,
  type PasswordChangeActionState,
} from '@/app/actions';
import type { RefObject } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';
import { ptBR } from '@/lib/i18n/pt-BR';
import { useActionToast } from '@/lib/hooks/use-action-toast';

type ChangePasswordModalProps = {
  onOpenChange: (open: boolean) => void;
  open: boolean;
  returnFocusRef: RefObject<HTMLElement | null>;
};

const initialActionState: PasswordChangeActionState = null;

export function ChangePasswordModal({
  onOpenChange,
  open,
  returnFocusRef,
}: ChangePasswordModalProps) {
  const [state, formAction, isPending] = useActionState(
    changePasswordAction,
    initialActionState,
  );
  const formRef = useRef<HTMLFormElement>(null);
  useActionToast(state, ptBR.shell.passwordUpdated);

  return (
    <Modal
      confirmDisabled={isPending}
      confirmLabel={ptBR.shell.savePassword}
      onConfirm={() => formRef.current?.requestSubmit()}
      onOpenChange={onOpenChange}
      open={open}
      returnFocusRef={returnFocusRef}
      title={ptBR.shell.changePassword}
    >
      <form action={formAction} className="space-y-4" ref={formRef}>
        <div className="space-y-2">
          <Label htmlFor="new-password">{ptBR.shell.newPassword}</Label>
          <Input
            autoComplete="new-password"
            id="new-password"
            minLength={8}
            name="newPassword"
            required
            type="password"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirm-password">{ptBR.shell.confirmPassword}</Label>
          <Input
            autoComplete="new-password"
            id="confirm-password"
            name="confirmPassword"
            required
            type="password"
          />
        </div>
      </form>
    </Modal>
  );
}
