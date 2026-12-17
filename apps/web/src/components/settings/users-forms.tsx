'use client';

import { useRef, useState, useTransition } from 'react';
import type { FormEvent } from 'react';
import { MoreHorizontal, UserPlus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  createUserAction,
  resetUserPasswordAction,
  updateUserActiveAction,
  updateUserRoleAction,
} from '@/app/(app)/ajustes/actions';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { StatusBadge } from '@/components/ui/status-badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tag } from '@/components/ui/tag';
import { TemporaryPasswordRevealModal } from '@/components/settings/temporary-password-reveal-modal';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';
import type { FormActionState } from '@/lib/forms';
import type { UserRole } from '@/lib/settings/schemas';

type Profile = {
  id: string;
  full_name: string;
  email: string | null;
  role_key: string;
  active: boolean;
};

type PasswordReveal = {
  name: string;
  password: string;
};

function roleLabel(role: string) {
  const roleLabels: Record<UserRole, string> = {
    admin: ptBR.settings.users.roles.admin,
    manager: ptBR.settings.users.roles.manager,
    seller: ptBR.settings.users.roles.seller,
  };

  return roleLabels[role as UserRole] ?? role;
}

function RoleSelectForm({ profile }: { profile: Profile }) {
  const router = useRouter();
  const [role, setRole] = useState(profile.role_key);
  const [pending, startTransition] = useTransition();

  function saveRole(nextRole: string) {
    const previousRole = role;
    setRole(nextRole);
    const formData = new FormData();
    formData.set('role', nextRole);

    startTransition(async () => {
      try {
        const result = await updateUserRoleAction(profile.id, null, formData);
        if (result?.error) {
          setRole(previousRole);
          notify.error(result.error);
          return;
        }

        notify.success(ptBR.settings.users.roleSaved);
        router.refresh();
      } catch {
        setRole(previousRole);
        notify.error(ptBR.settings.users.roleError);
      }
    });
  }

  return (
    <div className="w-44">
      <Select disabled={pending} onValueChange={saveRole} value={role}>
        <SelectTrigger
          aria-label={`${ptBR.settings.users.role}: ${profile.full_name}`}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="admin">
            {ptBR.settings.users.roles.admin}
          </SelectItem>
          <SelectItem value="manager">
            {ptBR.settings.users.roles.manager}
          </SelectItem>
          <SelectItem value="seller">
            {ptBR.settings.users.roles.seller}
          </SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

function UserActionsMenu({ profile }: { profile: Profile }) {
  const router = useRouter();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [dialog, setDialog] = useState<'deactivate' | 'reset' | null>(null);
  const [passwordReveal, setPasswordReveal] = useState<PasswordReveal | null>(
    null,
  );
  const [pending, startTransition] = useTransition();

  function deactivate() {
    startTransition(async () => {
      try {
        const result = await updateUserActiveAction(
          profile.id,
          false,
          null,
          new FormData(),
        );
        if (result?.error) {
          notify.error(result.error);
          return;
        }

        notify.success(ptBR.settings.users.userDeactivated);
        setDialog(null);
        router.refresh();
      } catch {
        notify.error(ptBR.settings.users.activeError);
      }
    });
  }

  function reactivate() {
    startTransition(async () => {
      try {
        const result = await updateUserActiveAction(
          profile.id,
          true,
          null,
          new FormData(),
        );
        if (result?.error) {
          notify.error(result.error);
          return;
        }

        notify.success(ptBR.settings.users.userReactivated);
        router.refresh();
      } catch {
        notify.error(ptBR.settings.users.activeError);
      }
    });
  }

  function resetPassword() {
    startTransition(async () => {
      try {
        const result = await resetUserPasswordAction(profile.id);
        if (result?.error) {
          notify.error(result.error);
          return;
        }
        if (!result?.temporaryPassword) {
          notify.error(ptBR.settings.users.passwordResetError);
          return;
        }

        setDialog(null);
        setPasswordReveal({
          name: profile.full_name,
          password: result.temporaryPassword,
        });
      } catch {
        notify.error(ptBR.settings.users.passwordResetError);
      }
    });
  }

  return (
    <>
      <DropdownMenu
        label={`Ações para ${profile.full_name}`}
        triggerRef={triggerRef}
        trigger={<MoreHorizontal aria-hidden="true" size={16} />}
      >
        <DropdownMenuItem onClick={() => setDialog('reset')}>
          {ptBR.settings.users.resetPassword}
        </DropdownMenuItem>
        {profile.active ? (
          <DropdownMenuItem destructive onClick={() => setDialog('deactivate')}>
            {ptBR.settings.users.deactivate}
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem disabled={pending} onClick={reactivate}>
            {ptBR.settings.users.reactivate}
          </DropdownMenuItem>
        )}
      </DropdownMenu>
      <Modal
        confirmDisabled={pending}
        confirmLabel={ptBR.settings.users.resetPassword}
        onConfirm={resetPassword}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        open={dialog === 'reset'}
        returnFocusRef={triggerRef}
        subtitle={ptBR.settings.users.resetPasswordConfirm(profile.full_name)}
        title={ptBR.settings.users.resetPassword}
      >
        {null}
      </Modal>
      <Modal
        confirmDisabled={pending}
        confirmLabel={ptBR.settings.users.deactivate}
        confirmVariant="destructive-solid"
        onConfirm={deactivate}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        open={dialog === 'deactivate'}
        returnFocusRef={triggerRef}
        subtitle={ptBR.settings.users.deactivateConfirm(profile.full_name)}
        title={`${ptBR.settings.users.deactivate} usuário?`}
      >
        {null}
      </Modal>
      {passwordReveal ? (
        <TemporaryPasswordRevealModal
          name={passwordReveal.name}
          onOpenChange={(open) => {
            if (!open) setPasswordReveal(null);
          }}
          open
          password={passwordReveal.password}
          returnFocusRef={triggerRef}
        />
      ) : null}
    </>
  );
}

export function UsersTable({
  profiles,
  currentUserId,
}: {
  profiles: Profile[];
  currentUserId: string;
}) {
  return (
    <Card>
      <CardContent className="p-0">
        <Table containerClassName="rounded-card border-0 bg-transparent">
          <TableHeader>
            <TableRow>
              <TableHead className="whitespace-nowrap">
                {ptBR.settings.users.name}
              </TableHead>
              <TableHead className="whitespace-nowrap">
                {ptBR.settings.users.email}
              </TableHead>
              <TableHead className="whitespace-nowrap">
                {ptBR.settings.users.role}
              </TableHead>
              <TableHead className="whitespace-nowrap">
                {ptBR.settings.users.status}
              </TableHead>
              <TableHead className="w-12 text-center">
                <span className="sr-only">{ptBR.settings.users.actions}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {profiles.length > 0 ? (
              profiles.map((profile) => {
                const isCurrentUser = profile.id === currentUserId;

                return (
                  <TableRow key={profile.id}>
                    <TableCell className="whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span className="text-body font-semibold">
                          {profile.full_name}
                        </span>
                        {isCurrentUser ? <Tag>Você</Tag> : null}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {profile.email ?? '—'}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {isCurrentUser ? (
                        roleLabel(profile.role_key)
                      ) : (
                        <RoleSelectForm
                          key={`${profile.id}-${profile.role_key}`}
                          profile={profile}
                        />
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <StatusBadge
                        active={profile.active}
                        activeLabel={ptBR.settings.users.active}
                        inactiveLabel={ptBR.settings.users.inactive}
                      />
                    </TableCell>
                    <TableCell className="text-center">
                      {isCurrentUser ? null : (
                        <UserActionsMenu
                          key={`${profile.id}-${profile.active}`}
                          profile={profile}
                        />
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            ) : (
              <TableRow>
                <TableCell className="text-center text-texto2" colSpan={5}>
                  {ptBR.settings.users.noUsers}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function CreateUserModal({
  onCreated,
  onOpenChange,
  open,
}: {
  onCreated: (passwordReveal: PasswordReveal) => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) {
  const [state, setState] = useState<FormActionState>(null);
  const [formKey, setFormKey] = useState(0);
  const [pending, startTransition] = useTransition();

  function changeOpen(nextOpen: boolean) {
    if (!nextOpen) {
      setState(null);
      setFormKey((current) => current + 1);
    }
    onOpenChange(nextOpen);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const name = String(formData.get('full_name') ?? '').trim();

    startTransition(async () => {
      try {
        const result = await createUserAction(null, formData);
        if (result?.ok && result.temporaryPassword) {
          onCreated({ name, password: result.temporaryPassword });
          changeOpen(false);
          return;
        }

        setState(result);
      } catch {
        setState({ error: ptBR.settings.users.createError });
      }
    });
  }

  const fieldErrors = state?.fieldErrors;

  return (
    <Modal
      cancelDisabled={pending}
      confirmDisabled={pending}
      confirmForm="new-user-form"
      confirmLabel={
        pending ? ptBR.settings.users.creating : ptBR.settings.users.create
      }
      confirmType="submit"
      onOpenChange={changeOpen}
      open={open}
      title={ptBR.settings.users.newUser}
    >
      <form
        className="space-y-4"
        id="new-user-form"
        key={formKey}
        noValidate
        onSubmit={submit}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            error={fieldErrors?.full_name?.[0]}
            label={ptBR.settings.users.name}
            required
          >
            <Input autoComplete="name" name="full_name" />
          </Field>
          <Field
            error={fieldErrors?.email?.[0]}
            label={ptBR.settings.users.email}
            required
          >
            <Input autoComplete="email" name="email" type="email" />
          </Field>
          <Select defaultValue="seller" name="role">
            <Field
              error={fieldErrors?.role?.[0]}
              label={ptBR.settings.users.role}
              required
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
            </Field>
            <SelectContent>
              <SelectItem value="admin">
                {ptBR.settings.users.roles.admin}
              </SelectItem>
              <SelectItem value="manager">
                {ptBR.settings.users.roles.manager}
              </SelectItem>
              <SelectItem value="seller">
                {ptBR.settings.users.roles.seller}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        {state?.error && !fieldErrors ? (
          <p className="text-meta text-alerta" role="alert">
            {state.error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}

export function NewUserAction() {
  const [open, setOpen] = useState(false);
  const [passwordReveal, setPasswordReveal] = useState<PasswordReveal | null>(
    null,
  );

  return (
    <>
      <Button iconLeft={UserPlus} onClick={() => setOpen(true)} type="button">
        {ptBR.settings.users.newUser}
      </Button>
      <CreateUserModal
        onCreated={setPasswordReveal}
        onOpenChange={setOpen}
        open={open}
      />
      {passwordReveal ? (
        <TemporaryPasswordRevealModal
          name={passwordReveal.name}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setPasswordReveal(null);
          }}
          open
          password={passwordReveal.password}
        />
      ) : null}
    </>
  );
}
