import type {AdminPermission, AdminRole, SessionUser} from '@/api/types';
import {navItems} from '@/lib/nav';

export type Permission = AdminPermission;

export const ALL_PERMISSIONS: Permission[] = [
  'dashboard:read',
  'verification:read',
  'verification:write',
  'professionals:read',
  'professionals:write',
  'clients:read',
  'clients:write',
  'leads:read',
  'leads:write',
  'online_plans:read',
  'billing:read',
  'founding_members:read',
  'credits:read',
  'credits:write',
  'credits:adjust',
  'lead_pricing:read',
  'lead_pricing:write',
  'services:read',
  'services:write',
  'cms:read',
  'cms:write',
  'support:read',
  'support:write',
  'settings:read',
  'settings:write',
  'messages:read',
  'admins:read',
  'admins:write',
  'activity:read',
  'error_logs:read',
  'error_logs:write',
];

/** Old shared permission → the module permissions it used to cover. */
const INHERITED: Partial<Record<Permission, Permission[]>> = {
  'clients:read': ['online_plans:read'],
  'credits:read': ['billing:read', 'founding_members:read', 'lead_pricing:read'],
  'credits:write': ['lead_pricing:write'],
  'activity:read': ['error_logs:read', 'error_logs:write'],
};

/** Upgrade permissions from a session saved before modules had their own keys. */
export function expandLegacyPermissions(permissions: Permission[]): Permission[] {
  return [...new Set([...permissions, ...permissions.flatMap(key => INHERITED[key] ?? [])])];
}

const DEFAULT_BY_ROLE: Record<string, Permission[]> = {
  super: [...ALL_PERMISSIONS],
  reviewer: [
    'dashboard:read',
    'verification:read',
    'verification:write',
    'professionals:read',
  ],
  support: [
    'dashboard:read',
    'clients:read',
    'clients:write',
    'support:read',
    'support:write',
    'messages:read',
    'online_plans:read',
    'billing:read',
    'founding_members:read',
    'credits:read',
    'credits:adjust',
    'lead_pricing:read',
  ],
};

function permissionsOf(actor: SessionUser | AdminRole): Permission[] {
  if (typeof actor === 'string') {
    return DEFAULT_BY_ROLE[actor] ?? [];
  }
  if (actor.permissions && actor.permissions.length > 0) {
    return actor.permissions;
  }
  return DEFAULT_BY_ROLE[actor.role] ?? [];
}

export function can(actor: SessionUser | AdminRole, permission: Permission) {
  return permissionsOf(actor).includes(permission);
}

/** Pages without their own sidebar item. */
const NON_NAV_PATHS: Record<string, Permission> = {
  subscriptions: 'billing:read',
  messages: 'messages:read',
};

/** Page guard comes from the sidebar item, so both always use the same permission. */
export function permissionForPath(pathname: string): Permission {
  if (pathname === '/') {
    return 'dashboard:read';
  }
  const segment = pathname.split('/').filter(Boolean)[0] ?? '';
  const navItem = navItems.find(item => item.href === `/${segment}`);
  return navItem?.permission ?? NON_NAV_PATHS[segment] ?? 'dashboard:read';
}
