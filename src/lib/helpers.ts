import {navItems} from '@/lib/nav';

export function roleLabel(role: string) {
  switch (role) {
    case 'super':
      return 'Super admin';
    case 'reviewer':
      return 'Reviewer';
    case 'support':
      return 'Support';
    default:
      return role;
  }
}

/** Permission module names, taken from the sidebar so both always match. */
const MODULE_LABELS: Record<string, string> = Object.fromEntries(
  navItems.map(item => [item.permission.split(':')[0], item.label]),
);

export function moduleLabel(module: string) {
  return MODULE_LABELS[module] ?? module.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

/** @deprecated Prefer roleLabel(role) for custom roles. */
export const roleLabels: Record<string, string> = {
  super: 'Super admin',
  reviewer: 'Reviewer',
  support: 'Support',
};
