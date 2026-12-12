'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { SettingsLabel as Label } from '@/components/settings/settings-label';
import { Tag } from '@/components/ui/tag';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  createUserAction,
  updateUserActiveAction,
  updateUserRoleAction,
} from '@/app/(app)/ajustes/actions';
import type { UserRole } from '@/lib/settings/schemas';
import { ptBR } from '@/lib/i18n/pt-BR';
import type { FormActionState } from '@/lib/forms';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useFormAction } from '@/components/forms/use-form-action';

type Profile = {
  id: string;
  full_name: string;
  email: string | null;
  role_key: string;
  active: boolean;
};

function roleLabel(role: string) {
  const roleLabels: Record<UserRole, string> = {
    admin: ptBR.settings.users.roles.admin,
    manager: ptBR.settings.users.roles.manager,
    seller: ptBR.settings.users.roles.seller,
  };

  return roleLabels[role as UserRole] ?? role;
}

function ActionMessage({
  state,
  successMessage,
}: {
  state: FormActionState;
  successMessage: string;
}) {
  if (state?.ok) {
    return (
      <p aria-live="polite" className="text-xs text-marinho">
        {successMessage}
      </p>
    );
  }

  if (state?.error) {
    return (
      <p aria-live="polite" className="text-xs text-alerta bg-alerta/8">
        {state.error}
      </p>
    );
  }

  return null;
}

function RoleSelectForm({ profile }: { profile: Profile }) {
  const [state, onSubmit, isPending] = useFormAction(
    updateUserRoleAction.bind(null, profile.id),
  );

  return (
    <div className="space-y-1">
      <form
        className="flex items-center gap-2"
        method="post"
        onSubmit={onSubmit}
      >
        <div className="w-[180px] shrink-0">
          <Select defaultValue={profile.role_key} name="role">
            <SelectTrigger
              aria-label={`${ptBR.settings.users.role}: ${profile.full_name}`}
              id={`role-${profile.id}`}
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
        <Button
          disabled={isPending}
          size="sm"
          type="submit"
          variant="secondary"
        >
          {isPending
            ? ptBR.settings.users.savingRole
            : ptBR.settings.users.saveRole}
        </Button>
      </form>
      <ActionMessage
        state={state}
        successMessage={ptBR.settings.users.roleSaved}
      />
    </div>
  );
}

function UserStatusAction({ profile }: { profile: Profile }) {
  const [state, onSubmit, isPending] = useFormAction(
    updateUserActiveAction.bind(null, profile.id, !profile.active),
  );

  return (
    <div className="flex items-center gap-2">
      <form method="post" onSubmit={onSubmit}>
        <Button
          className={profile.active ? 'text-alerta' : undefined}
          disabled={isPending}
          size="sm"
          type="submit"
          variant="secondary"
        >
          {isPending
            ? ptBR.settings.users.updatingStatus
            : profile.active
              ? ptBR.settings.users.deactivate
              : ptBR.settings.users.reactivate}
        </Button>
      </form>
      <ActionMessage
        state={state}
        successMessage={ptBR.settings.users.activeSaved}
      />
    </div>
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
    <Table containerClassName="rounded-card border-fio bg-branco">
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
          <TableHead className="whitespace-nowrap">
            {ptBR.settings.users.actions}
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {profiles.length > 0 ? (
          profiles.map((profile) => (
            <TableRow key={profile.id}>
              <TableCell className="whitespace-nowrap font-medium">
                {profile.full_name}
              </TableCell>
              <TableCell className="whitespace-nowrap">
                {profile.email ?? '—'}
              </TableCell>
              <TableCell className="whitespace-nowrap">
                {profile.id === currentUserId ? (
                  roleLabel(profile.role_key)
                ) : (
                  <RoleSelectForm
                    key={`${profile.id}-${profile.role_key}`}
                    profile={profile}
                  />
                )}
              </TableCell>
              <TableCell className="whitespace-nowrap">
                <Tag
                  className={
                    profile.active
                      ? 'bg-verde/8 text-verde'
                      : 'bg-faixa text-texto2'
                  }
                >
                  {profile.active
                    ? ptBR.settings.users.active
                    : ptBR.settings.users.inactive}
                </Tag>
              </TableCell>
              <TableCell className="whitespace-nowrap">
                {profile.id === currentUserId ? (
                  '—'
                ) : (
                  <UserStatusAction
                    key={`${profile.id}-${profile.active}`}
                    profile={profile}
                  />
                )}
              </TableCell>
            </TableRow>
          ))
        ) : (
          <TableRow>
            <TableCell className="text-center text-texto2" colSpan={5}>
              {ptBR.settings.users.noUsers}
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}

export function NewUserForm() {
  const [state, onSubmit, isPending] = useFormAction(createUserAction, {
    resetOnSuccess: true,
  });

  return (
    <Card className="rounded-card border-fio bg-branco">
      <CardHeader>
        <CardTitle className="text-[15px] font-semibold leading-[1.35]">
          {ptBR.settings.users.newUser}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form className="space-y-5" method="post" onSubmit={onSubmit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="new-user-name">
                {ptBR.settings.users.fullName}
              </Label>
              <Input
                autoComplete="name"
                id="new-user-name"
                name="full_name"
                required
                type="text"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="new-user-email">
                {ptBR.settings.users.email}
              </Label>
              <Input
                autoComplete="email"
                id="new-user-email"
                name="email"
                required
                type="email"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="new-user-role">{ptBR.settings.users.role}</Label>
              <Select defaultValue="seller" name="role">
                <SelectTrigger id="new-user-role">
                  <SelectValue placeholder={ptBR.settings.users.selectRole} />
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
            <div className="flex flex-col gap-2">
              <Label htmlFor="new-user-password">
                {ptBR.settings.users.initialPassword}
              </Label>
              <Input
                autoComplete="new-password"
                id="new-user-password"
                minLength={8}
                name="password"
                required
                type="password"
              />
            </div>
          </div>
          <Button disabled={isPending} type="submit">
            {isPending
              ? ptBR.settings.users.creating
              : ptBR.settings.users.create}
          </Button>
          <ActionMessage
            state={state}
            successMessage={ptBR.settings.users.userCreated}
          />
        </form>
      </CardContent>
    </Card>
  );
}
