'use client';

import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { FormEvent } from 'react';
import {
  createRoleAction,
  deleteRoleAction,
  renameRoleAction,
  setRolePermissionAction,
} from '@/app/(app)/ajustes/role-actions';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InfoStrip, Modal } from '@/components/ui/modal';
import { Toggle } from '@/components/ui/toggle';
import { Tooltip } from '@/components/ui/tooltip';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';
import { sortRoleOptions, type RoleOption } from '@/lib/settings/roles';

export type ProfilePermission = {
  key: string;
  area: string;
  label_pt: string;
  description_pt: string;
  position: number;
  requires: string[];
};

type RolePermission = {
  role_key: string;
  permission_key: string;
};

const orderedAreas = [
  'contacts',
  'sales',
  'inventory',
  'ai',
  'settings',
  'dashboard',
  'system',
] as const;

export function groupPermissionsByArea(
  permissions: ProfilePermission[],
): { area: string; label: string; permissions: ProfilePermission[] }[] {
  const labels: Record<string, string> = {
    ...ptBR.settings.profiles.areas,
    other: ptBR.settings.profiles.otherArea,
  };
  const grouped = new Map<string, ProfilePermission[]>();

  for (const permission of permissions) {
    const area = orderedAreas.includes(
      permission.area as (typeof orderedAreas)[number],
    )
      ? permission.area
      : 'other';
    const rows = grouped.get(area) ?? [];
    rows.push(permission);
    grouped.set(area, rows);
  }

  return [...orderedAreas, ...(grouped.has('other') ? ['other'] : [])]
    .filter((area) => grouped.has(area))
    .map((area) => ({
      area,
      label: labels[area] ?? ptBR.settings.profiles.otherArea,
      permissions: (grouped.get(area) ?? []).sort(
        (left, right) =>
          left.position - right.position || left.key.localeCompare(right.key),
      ),
    }));
}

function LockedPermissionToggle({ label }: { label: string }) {
  return (
    <button
      aria-checked="true"
      aria-disabled="true"
      aria-label={label}
      className="group relative flex h-8 w-12 shrink-0 items-center rounded-full bg-transparent focus-visible:outline-none focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-50"
      data-slot="toggle"
      disabled
      role="switch"
      type="button"
    >
      <span
        aria-hidden="true"
        className="absolute left-1.5 top-1/2 h-5 w-9 -translate-y-1/2 rounded-full bg-marinho transition-colors"
      />
      <span
        aria-hidden="true"
        className="absolute left-2 top-2 size-4 translate-x-4 rounded-full bg-branco transition-transform"
      />
    </button>
  );
}

type RoleProfilesProps = {
  roles: RoleOption[];
  permissions: ProfilePermission[];
  rolePermissions: RolePermission[];
  userCounts: Record<string, number>;
};

export function RoleProfiles({
  roles: initialRoles,
  permissions,
  rolePermissions: initialRolePermissions,
  userCounts: initialUserCounts,
}: RoleProfilesProps) {
  const router = useRouter();
  const [roles, setRoles] = useState(() => sortRoleOptions(initialRoles));
  const [rolePermissions, setRolePermissions] = useState(
    initialRolePermissions,
  );
  const [userCounts, setUserCounts] = useState(initialUserCounts);
  const [selectedRoleKey, setSelectedRoleKey] = useState(
    () =>
      initialRoles.find(({ key }) => key === 'admin')?.key ??
      sortRoleOptions(initialRoles)[0]?.key ??
      '',
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createError, setCreateError] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [renameName, setRenameName] = useState('');
  const [pending, startTransition] = useTransition();

  const selectedRole = roles.find(({ key }) => key === selectedRoleKey) ?? null;
  const selectedRoleUserCount = userCounts[selectedRoleKey] ?? 0;
  const isAdmin = selectedRoleKey === 'admin';
  const permissionGroups = groupPermissionsByArea(permissions);

  function permissionIsEnabled(permissionKey: string) {
    return (
      isAdmin ||
      rolePermissions.some(
        (grant) =>
          grant.role_key === selectedRoleKey &&
          grant.permission_key === permissionKey,
      )
    );
  }

  function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = createName.trim();
    if (!name || name.length > 40) {
      setCreateError(ptBR.settings.profiles.invalidName);
      return;
    }

    setCreateError('');
    startTransition(async () => {
      try {
        const result = await createRoleAction(name);
        if ('error' in result || !result.roleKey) {
          setCreateError(
            'error' in result
              ? result.error
              : ptBR.settings.profiles.createError,
          );
          return;
        }

        setRoles((current) =>
          sortRoleOptions([
            ...current,
            { key: result.roleKey!, name_pt: name, is_system: false },
          ]),
        );
        setUserCounts((current) => ({ ...current, [result.roleKey!]: 0 }));
        setSelectedRoleKey(result.roleKey);
        setCreateName('');
        setCreateOpen(false);
        notify.success(ptBR.settings.profiles.created);
        router.refresh();
      } catch {
        setCreateError(ptBR.settings.profiles.createError);
      }
    });
  }

  function beginRename() {
    if (!selectedRole || isAdmin) return;
    setRenameName(selectedRole.name_pt);
    setRenaming(true);
  }

  function submitRename() {
    if (!selectedRole) return;
    const name = renameName.trim();
    if (!name || name.length > 40) {
      notify.error(ptBR.settings.profiles.invalidName);
      return;
    }

    startTransition(async () => {
      try {
        const result = await renameRoleAction(selectedRole.key, name);
        if ('error' in result) {
          notify.error(result.error);
          return;
        }

        setRoles((current) =>
          current.map((role) =>
            role.key === selectedRole.key ? { ...role, name_pt: name } : role,
          ),
        );
        setRenaming(false);
        notify.success(ptBR.settings.profiles.renamed);
        router.refresh();
      } catch {
        notify.error(ptBR.settings.profiles.renameError);
      }
    });
  }

  function removeRole() {
    if (!selectedRole || selectedRole.is_system) return;

    startTransition(async () => {
      try {
        const result = await deleteRoleAction(selectedRole.key);
        if ('error' in result) {
          notify.error(result.error);
          return;
        }

        const remainingRoles = roles.filter(
          ({ key }) => key !== selectedRole.key,
        );
        setRoles(remainingRoles);
        setUserCounts((current) => {
          const next = { ...current };
          delete next[selectedRole.key];
          return next;
        });
        setRolePermissions((current) =>
          current.filter((grant) => grant.role_key !== selectedRole.key),
        );
        setSelectedRoleKey(
          remainingRoles.find(({ key }) => key === 'admin')?.key ??
            remainingRoles[0]?.key ??
            '',
        );
        setDeleteOpen(false);
        notify.success(ptBR.settings.profiles.deleted);
        router.refresh();
      } catch {
        notify.error(ptBR.settings.profiles.deleteError);
      }
    });
  }

  function togglePermission(permissionKey: string, enabled: boolean) {
    const roleKey = selectedRoleKey;
    if (!roleKey || isAdmin) return;
    const wasEnabled = permissionIsEnabled(permissionKey);

    setRolePermissions((current) => {
      const remaining = current.filter(
        (grant) =>
          grant.role_key !== roleKey || grant.permission_key !== permissionKey,
      );
      return enabled
        ? [...remaining, { role_key: roleKey, permission_key: permissionKey }]
        : remaining;
    });

    startTransition(async () => {
      try {
        const result = await setRolePermissionAction(
          roleKey,
          permissionKey,
          enabled,
        );
        if ('error' in result) {
          setRolePermissions((current) => {
            const remaining = current.filter(
              (grant) =>
                grant.role_key !== roleKey ||
                grant.permission_key !== permissionKey,
            );
            return wasEnabled
              ? [
                  ...remaining,
                  { role_key: roleKey, permission_key: permissionKey },
                ]
              : remaining;
          });
          notify.error(result.error);
          return;
        }

        const refreshedPermissions = result.rolePermissions;
        if (refreshedPermissions) {
          setRolePermissions((current) => [
            ...current.filter((grant) => grant.role_key !== roleKey),
            ...refreshedPermissions,
          ]);
        }

        notify.success(ptBR.settings.profiles.permissionSaved);
        router.refresh();
      } catch {
        setRolePermissions((current) => {
          const remaining = current.filter(
            (grant) =>
              grant.role_key !== roleKey ||
              grant.permission_key !== permissionKey,
          );
          return wasEnabled
            ? [
                ...remaining,
                { role_key: roleKey, permission_key: permissionKey },
              ]
            : remaining;
        });
        notify.error(ptBR.settings.profiles.permissionSaveError);
      }
    });
  }

  return (
    <div className="min-w-0 space-y-5">
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <nav
          aria-label={ptBR.settings.profiles.title}
          className="min-w-0 overflow-x-auto"
        >
          <div className="flex w-max gap-2">
            {roles.map((role) => (
              <Chip
                key={role.key}
                onClick={() => {
                  setSelectedRoleKey(role.key);
                  setRenaming(false);
                }}
                selected={role.key === selectedRoleKey}
              >
                {role.name_pt}
              </Chip>
            ))}
          </div>
        </nav>
        <Button
          className="shrink-0"
          iconLeft={Plus}
          onClick={() => {
            setCreateName('');
            setCreateError('');
            setCreateOpen(true);
          }}
          type="button"
        >
          {ptBR.settings.profiles.newRole}
        </Button>
      </div>

      {selectedRole ? (
        <>
          <Card>
            <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                {renaming ? (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <Input
                      aria-label={ptBR.settings.profiles.roleName}
                      autoFocus
                      maxLength={40}
                      onChange={(event) => setRenameName(event.target.value)}
                      value={renameName}
                    />
                    <div className="flex gap-2">
                      <Button
                        disabled={pending}
                        onClick={submitRename}
                        type="button"
                      >
                        {ptBR.settings.profiles.save}
                      </Button>
                      <Button
                        disabled={pending}
                        onClick={() => setRenaming(false)}
                        type="button"
                        variant="secondary"
                      >
                        {ptBR.settings.profiles.cancel}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <h2 className="text-section-title">{selectedRole.name_pt}</h2>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                <span className="text-size-label text-texto2">
                  {ptBR.settings.profiles.userCount(selectedRoleUserCount)}
                </span>
                {!isAdmin && !renaming ? (
                  <Button
                    iconLeft={Pencil}
                    onClick={beginRename}
                    type="button"
                    variant="secondary"
                  >
                    {ptBR.settings.profiles.rename}
                  </Button>
                ) : null}
                {!selectedRole.is_system ? (
                  <Tooltip
                    content={
                      selectedRoleUserCount > 0
                        ? ptBR.settings.profiles.deleteDisabled
                        : ptBR.settings.profiles.delete
                    }
                  >
                    <span
                      className="inline-flex"
                      title={
                        selectedRoleUserCount > 0
                          ? ptBR.settings.profiles.deleteDisabled
                          : undefined
                      }
                    >
                      <Button
                        disabled={selectedRoleUserCount > 0 || pending}
                        iconLeft={Trash2}
                        onClick={() => setDeleteOpen(true)}
                        type="button"
                        variant="destructive"
                      >
                        {ptBR.settings.profiles.delete}
                      </Button>
                    </span>
                  </Tooltip>
                ) : null}
              </div>
            </CardContent>
          </Card>

          {isAdmin ? (
            <InfoStrip>{ptBR.settings.profiles.adminNotice}</InfoStrip>
          ) : null}

          <div className="grid min-w-0 gap-4 lg:grid-cols-2">
            {permissionGroups.map((group) => (
              <Card key={group.area}>
                <CardHeader className="px-4 pt-4">
                  <CardTitle>{group.label}</CardTitle>
                </CardHeader>
                <CardContent className="px-4 pb-3 pt-1">
                  {group.permissions.map((permission) => (
                    <div
                      className="flex flex-col gap-2 border-t border-fio py-3 first:border-0 sm:flex-row sm:items-center sm:justify-between"
                      key={permission.key}
                    >
                      <div className="min-w-0">
                        <p className="text-size-body font-semibold">
                          {permission.label_pt}
                        </p>
                        <p className="text-size-label text-texto2">
                          {permission.description_pt}
                        </p>
                        {permission.requires.length > 0 ? (
                          <p
                            className="truncate text-size-label text-texto2"
                            title={`${ptBR.settings.profiles.includes}: ${permission.requires
                              .map(
                                (requiredKey) =>
                                  permissions.find(
                                    (candidate) =>
                                      candidate.key === requiredKey,
                                  )?.label_pt,
                              )
                              .filter(Boolean)
                              .join(', ')}`}
                          >
                            {ptBR.settings.profiles.includes}:{' '}
                            {permission.requires
                              .map(
                                (requiredKey) =>
                                  permissions.find(
                                    (candidate) =>
                                      candidate.key === requiredKey,
                                  )?.label_pt,
                              )
                              .filter(Boolean)
                              .join(', ')}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex justify-end sm:shrink-0">
                        {isAdmin ? (
                          <LockedPermissionToggle label={permission.label_pt} />
                        ) : (
                          <Toggle
                            aria-label={permission.label_pt}
                            checked={permissionIsEnabled(permission.key)}
                            disabled={pending}
                            onCheckedChange={(enabled) =>
                              togglePermission(permission.key, enabled)
                            }
                          />
                        )}
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      ) : (
        <p className="text-size-body text-texto2">
          {ptBR.settings.profiles.loadingError}
        </p>
      )}

      <Modal
        cancelDisabled={pending}
        confirmDisabled={pending}
        confirmForm="create-role-form"
        confirmLabel={ptBR.settings.profiles.createRole}
        confirmType="submit"
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) {
            setCreateName('');
            setCreateError('');
          }
        }}
        open={createOpen}
        title={ptBR.settings.profiles.newRole}
      >
        <form
          className="space-y-4"
          id="create-role-form"
          onSubmit={submitCreate}
        >
          <Field
            error={createError}
            label={ptBR.settings.profiles.roleName}
            required
          >
            <Input
              autoFocus
              maxLength={40}
              onChange={(event) => setCreateName(event.target.value)}
              value={createName}
            />
          </Field>
        </form>
      </Modal>

      <Modal
        confirmDisabled={pending}
        confirmLabel={ptBR.settings.profiles.delete}
        confirmVariant="destructive-solid"
        onConfirm={() => void removeRole()}
        onOpenChange={setDeleteOpen}
        open={deleteOpen}
        subtitle={
          selectedRole
            ? ptBR.settings.profiles.deleteConfirm(selectedRole.name_pt)
            : undefined
        }
        title={ptBR.settings.profiles.delete}
      >
        {null}
      </Modal>
    </div>
  );
}
