'use client';

import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useEffect, useState} from 'react';
import {
  deleteAdmin,
  inviteAdmin,
  isApiError,
  listAdmins,
  resendAdminInvite,
  type AdminRole,
  type AdminUser,
  type SessionUser,
} from '@/api';
import type {AdminAccountStatus, AdminPermissionCatalogItem, AdminRoleRecord} from '@/api/types';
import {createAdminRole, listAdminRoles} from '@/lib/apis';
import {roleLabel} from '@/lib/helpers';
import {Badge} from '@/components/ui/Badge';
import {Button} from '@/components/ui/Button';
import {ConfirmDialog} from '@/components/ui/ConfirmDialog';
import {DataTable} from '@/components/ui/DataTable';
import {EmptyState} from '@/components/ui/EmptyState';
import {ErrorState} from '@/components/ui/ErrorState';
import {LoadingState} from '@/components/ui/LoadingState';
import {PageHeader} from '@/components/ui/PageHeader';
import {PermissionPills} from '@/components/admins/role-permission-pills';
import {can} from '@/lib/permissions';

const tableInputClass =
  'h-9 w-full rounded-lg border border-border bg-background px-2.5 text-sm outline-none focus:border-primary';

const tableSelectClass =
  'h-9 w-full rounded-lg border border-border bg-background px-2 text-sm outline-none focus:border-primary';

function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
}

function isLockedRole(role: AdminRoleRecord) {
  return Boolean(role.isLocked || role.slug === 'super');
}

function accountStatus(status: AdminAccountStatus | undefined, active: boolean) {
  const value = status ?? (active ? 'active' : 'disabled');
  if (value === 'invited') return {label: 'Invited', tone: 'sky' as const};
  if (value === 'invite_expired') return {label: 'Invite expired', tone: 'warning' as const};
  if (value === 'disabled') return {label: 'Disabled', tone: 'danger' as const};
  return {label: 'Active', tone: 'primary' as const};
}

function displayName(admin: AdminUser) {
  const name = admin.name.trim();
  if (name) return name;
  if (admin.status === 'invited' || admin.status === 'invite_expired') return 'Invited';
  return '—';
}

function pendingInvite(admin: AdminUser) {
  return admin.status === 'invited' || admin.status === 'invite_expired';
}

function inviteNoticeText(email: string, emailSent: boolean, resent: boolean) {
  if (!emailSent) {
    return `Invite saved for ${email}, but email is not configured on this server. The link was written to the API log.`;
  }
  return resent ? `Invite resent to ${email}.` : `Invite sent to ${email}.`;
}

function formatWhen(value: string | null) {
  if (!value) {
    return 'Never';
  }
  return new Date(value).toLocaleString();
}

export function AdminsScreen({actor}: {actor: SessionUser}) {
  const router = useRouter();
  const canWrite = can(actor, 'admins:write');
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [roles, setRoles] = useState<AdminRoleRecord[]>([]);
  const [catalog, setCatalog] = useState<AdminPermissionCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [roleError, setRoleError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [creatingRole, setCreatingRole] = useState(false);
  const [inviteNotice, setInviteNotice] = useState<string | null>(null);
  const [resendingId, setResendingId] = useState<number | null>(null);
  const [pendingCancel, setPendingCancel] = useState<AdminUser | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [invite, setInvite] = useState({
    email: '',
    role: '' as AdminRole | '',
  });

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [adminRows, rolePayload] = await Promise.all([listAdmins(), listAdminRoles()]);
      setAdmins(adminRows);
      setRoles(rolePayload.roles);
      setCatalog(rolePayload.catalog);
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Could not load access management.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const onInvite = async () => {
    if (!invite.role) return;
    setCreating(true);
    setFormError(null);
    setInviteNotice(null);
    try {
      const result = await inviteAdmin({
        email: invite.email,
        role: invite.role,
      });
      const email = invite.email.trim();
      setInvite({email: '', role: ''});
      setInviteNotice(inviteNoticeText(email, result.emailSent, result.resent));
      await load();
    } catch (err) {
      setFormError(isApiError(err) ? err.message : 'Could not send invite.');
    } finally {
      setCreating(false);
    }
  };

  const onResend = async (admin: AdminUser) => {
    setResendingId(admin.id);
    setFormError(null);
    setInviteNotice(null);
    try {
      const result = await resendAdminInvite(admin.id);
      setInviteNotice(inviteNoticeText(admin.email, result.emailSent, true));
      await load();
    } catch (err) {
      setFormError(isApiError(err) ? err.message : 'Could not resend invite.');
    } finally {
      setResendingId(null);
    }
  };

  const onCancelInvite = async () => {
    if (!pendingCancel) return;
    setCancelling(true);
    setFormError(null);
    try {
      await deleteAdmin(pendingCancel.id);
      setPendingCancel(null);
      setInviteNotice(`Invite for ${pendingCancel.email} was cancelled.`);
      await load();
    } catch (err) {
      setFormError(isApiError(err) ? err.message : 'Could not cancel invite.');
      setPendingCancel(null);
    } finally {
      setCancelling(false);
    }
  };

  const onCreateRole = async () => {
    const slug = slugify(newRoleName);
    if (!slug || slug === 'super') {
      setRoleError('Choose a different role name.');
      return;
    }
    setCreatingRole(true);
    setRoleError(null);
    try {
      const created = await createAdminRole({
        name: newRoleName.trim(),
        slug,
        permissions: ['dashboard:read'],
      });
      setNewRoleName('');
      router.push(`/admins/roles/${created.id}`);
    } catch (err) {
      setRoleError(isApiError(err) ? err.message : 'Could not create role.');
      setCreatingRole(false);
    }
  };

  const canSubmitInvite =
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invite.email.trim()) && Boolean(invite.role);

  if (loading && admins.length === 0 && roles.length === 0) {
    return <LoadingState label="Loading access management..." />;
  }

  if (error && admins.length === 0 && roles.length === 0) {
    return <ErrorState body={error} onRetry={() => void load()} />;
  }

  return (
    <>
      <PageHeader
        title="Access Management"
        actions={
          <Button variant="outline" size="sm" onClick={() => void load()}>
            Refresh
          </Button>
        }
      />

      {error ? (
        <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-destructive">{error}</p>
      ) : null}

      {formError ? (
        <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-destructive">{formError}</p>
      ) : null}

      {inviteNotice ? (
        <p className="mb-4 rounded-xl bg-primary-soft px-4 py-3 text-sm text-primary-deep">
          {inviteNotice}
        </p>
      ) : null}

      {roleError ? (
        <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-destructive">{roleError}</p>
      ) : null}

      {!canWrite ? (
        <p className="mb-4 rounded-xl bg-primary-soft px-4 py-3 text-sm text-primary-deep">
          View only - changes require access management write permission.
        </p>
      ) : null}

      <h2 className="mb-4 text-lg font-semibold text-foreground">Users</h2>
      <div className="mb-8">
        {admins.length === 0 && !canWrite ? (
          <EmptyState title="No users" body="Add the first operator below." />
        ) : (
          <DataTable
            columnHeaderClassNames={[
              undefined,
              undefined,
              undefined,
              undefined,
              undefined,
              'text-right',
            ]}
            columns={['Name', 'Email', 'Role', 'Status', 'Last login', 'Actions']}>
            {admins.map(admin => (
              <tr key={admin.id} className="border-b border-border last:border-0">
                <td className="px-4 py-3 font-medium text-foreground">{displayName(admin)}</td>
                <td className="px-4 py-3 text-muted-foreground">{admin.email}</td>
                <td className="px-4 py-3">
                  <Badge tone={admin.role === 'super' ? 'primary' : 'muted'}>
                    {roles.find(role => role.slug === admin.role)?.name ?? roleLabel(admin.role)}
                  </Badge>
                </td>
                <td className="px-4 py-3">
                  <Badge tone={accountStatus(admin.status, admin.active).tone}>
                    {accountStatus(admin.status, admin.active).label}
                  </Badge>
                </td>
                <td className="px-4 py-3 text-muted-foreground">{formatWhen(admin.lastLogin)}</td>
                <td className="px-4 py-3 text-end">
                  <div className="flex flex-wrap justify-end gap-2">
                    <Link href={`/admins/${admin.id}`}>
                      <Button variant="outline" size="sm">
                        View
                      </Button>
                    </Link>
                    {canWrite && pendingInvite(admin) ? (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={resendingId === admin.id}
                          onClick={() => void onResend(admin)}>
                          {resendingId === admin.id ? 'Sending...' : 'Resend'}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setPendingCancel(admin)}>
                          Cancel
                        </Button>
                      </>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
            {canWrite ? (
              <tr className="border-t-2 border-border bg-primary-soft/40">
                <td className="px-4 py-2 text-sm text-muted-foreground">New invite</td>
                <td className="px-4 py-2">
                  <input
                    className={tableInputClass}
                    type="email"
                    value={invite.email}
                    onChange={e => setInvite(s => ({...s, email: e.target.value}))}
                    placeholder="Email"
                    aria-label="Invite email"
                  />
                </td>
                <td className="px-4 py-2">
                  <select
                    className={tableSelectClass}
                    value={invite.role}
                    aria-label="Invite role"
                    onChange={e => setInvite(s => ({...s, role: e.target.value}))}>
                    <option value="">Role</option>
                    {roles.map(role => (
                      <option key={role.slug} value={role.slug}>
                        {role.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-2" />
                <td className="px-4 py-2" />
                <td className="px-4 py-2 text-right">
                  <Button
                    size="sm"
                    disabled={creating || !canSubmitInvite}
                    onClick={() => void onInvite()}>
                    {creating ? 'Sending...' : 'Send invite'}
                  </Button>
                </td>
              </tr>
            ) : null}
          </DataTable>
        )}
      </div>

      <h2 className="mb-4 text-lg font-semibold text-foreground">Roles & Permissions</h2>
      <div className="mb-8">
        {roles.length === 0 && !canWrite ? (
          <EmptyState title="No roles" body="Create the first role below." />
        ) : (
          <DataTable
            columnHeaderClassNames={[undefined, undefined, 'text-right']}
            columns={['Role', 'Permissions', 'Actions']}>
            {roles.map(role => {
              const locked = isLockedRole(role);
              return (
                <tr key={role.id} className="border-b border-border last:border-0">
                  <td className="px-4 py-3 font-medium text-foreground">{role.name}</td>
                  <td className="px-4 py-3">
                    <PermissionPills
                      permissions={role.permissions}
                      catalog={catalog}
                      allPermissions={locked}
                    />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link href={`/admins/roles/${role.id}`}>
                      <Button size="sm" variant="outline">
                        View
                      </Button>
                    </Link>
                  </td>
                </tr>
              );
            })}
            {canWrite ? (
              <tr className="border-t-2 border-border bg-primary-soft/40">
                <td className="px-4 py-2">
                  <input
                    className={tableInputClass}
                    value={newRoleName}
                    onChange={e => setNewRoleName(e.target.value)}
                    placeholder="New role name"
                  />
                </td>
                <td className="px-4 py-2">
                  <PermissionPills permissions={['dashboard:read']} catalog={catalog} />
                </td>
                <td className="px-4 py-2 text-right">
                  <Button
                    size="sm"
                    disabled={creatingRole || !newRoleName.trim()}
                    onClick={() => void onCreateRole()}>
                    {creatingRole ? 'Adding...' : 'Add'}
                  </Button>
                </td>
              </tr>
            ) : null}
          </DataTable>
        )}
      </div>

      <ConfirmDialog
        open={pendingCancel !== null}
        title="Cancel this invite?"
        body={
          pendingCancel
            ? `${pendingCancel.email} will not be able to use the invite link.`
            : ''
        }
        confirmLabel="Cancel invite"
        destructive
        onClose={() => {
          if (!cancelling) setPendingCancel(null);
        }}
        onConfirm={() => void onCancelInvite()}
      />
    </>
  );
}
