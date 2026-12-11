'use client';

import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
  type SettingsActionState,
} from '@/app/(app)/configuracoes/actions';
import type { UserRole } from '@/lib/settings/schemas';
import { ptBR } from '@/lib/i18n/pt-BR';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useSettingsFormAction } from './use-settings-form-action';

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
  state: SettingsActionState;
  successMessage: string;
}) {
  if (state?.ok) {
    return (
      <p aria-live="polite" className="text-xs text-green-700">
        {successMessage}
      </p>
    );
  }

  if (state?.error) {
    return (
      <p aria-live="polite" className="text-xs text-red-700">
        {state.error}
      </p>
    );
  }

  return null;
}

function RoleSelectForm({ profile }: { profile: Profile }) {
  const [state, onSubmit, isPending] = useSettingsFormAction(
    updateUserRoleAction.bind(null, profile.id),
  );

  return (
    <form
      className="flex min-w-48 flex-col gap-2"
      method="post"
      onSubmit={onSubmit}
    >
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
      <Button disabled={isPending} size="sm" type="submit" variant="outline">
        {isPending
          ? ptBR.settings.users.savingRole
          : ptBR.settings.users.saveRole}
      </Button>
      <ActionMessage
        state={state}
        successMessage={ptBR.settings.users.roleSaved}
      />
    </form>
  );
}

function UserStatusAction({ profile }: { profile: Profile }) {
  const [state, onSubmit, isPending] = useSettingsFormAction(
    updateUserActiveAction.bind(null, profile.id, !profile.active),
  );

  return (
    <div className="flex flex-col items-start gap-2">
      <span
        className={
          profile.active
            ? 'text-sm font-medium text-green-700'
            : 'text-sm font-medium text-neutral-500'
        }
      >
        {profile.active
          ? ptBR.settings.users.active
          : ptBR.settings.users.inactive}
      </span>
      <form method="post" onSubmit={onSubmit}>
        <Button
          disabled={isPending}
          size="sm"
          type="submit"
          variant={profile.active ? 'destructive' : 'outline'}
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
    <div className="rounded-lg border border-neutral-200 bg-white">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{ptBR.settings.users.name}</TableHead>
            <TableHead>{ptBR.settings.users.email}</TableHead>
            <TableHead>{ptBR.settings.users.role}</TableHead>
            <TableHead>{ptBR.settings.users.status}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {profiles.length > 0 ? (
            profiles.map((profile) => (
              <TableRow key={profile.id}>
                <TableCell className="font-medium">
                  {profile.full_name}
                </TableCell>
                <TableCell>{profile.email ?? '—'}</TableCell>
                <TableCell>
                  {profile.id === currentUserId ? (
                    roleLabel(profile.role_key)
                  ) : (
                    <RoleSelectForm
                      key={`${profile.id}-${profile.role_key}`}
                      profile={profile}
                    />
                  )}
                </TableCell>
                <TableCell>
                  {profile.id === currentUserId ? (
                    <span
                      className={
                        profile.active
                          ? 'text-sm font-medium text-green-700'
                          : 'text-sm font-medium text-neutral-500'
                      }
                    >
                      {profile.active
                        ? ptBR.settings.users.active
                        : ptBR.settings.users.inactive}
                    </span>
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
              <TableCell className="text-center text-neutral-500" colSpan={4}>
                {ptBR.settings.users.noUsers}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

export function NewUserForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, onSubmit, isPending] = useSettingsFormAction(createUserAction);

  useEffect(() => {
    if (state?.ok) {
      formRef.current?.reset();
    }
  }, [state]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{ptBR.settings.users.newUser}</CardTitle>
        <CardDescription>{ptBR.settings.users.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-5"
          method="post"
          onSubmit={onSubmit}
          ref={formRef}
        >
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
