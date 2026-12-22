import type {SessionUser} from '@/api/types';
import {config} from './config';
import {expandLegacyPermissions} from './permissions';

/** Bump when permission keys are split, so older cookies are upgraded on read. */
const PERMISSIONS_VERSION = 2;

type StoredSession = SessionUser & {permissionsVersion?: number};

export function encodeSession(user: SessionUser) {
  const stored: StoredSession = {...user, permissionsVersion: PERMISSIONS_VERSION};
  return encodeURIComponent(JSON.stringify(stored));
}

export function decodeSession(value: string | undefined | null): SessionUser | null {
  if (!value) {
    return null;
  }
  try {
    const {permissionsVersion, ...parsed} = JSON.parse(
      decodeURIComponent(value),
    ) as StoredSession;
    if (!parsed.id || !parsed.email || !parsed.role) {
      return null;
    }
    const permissions = Array.isArray(parsed.permissions) ? parsed.permissions : undefined;
    return {
      ...parsed,
      permissions:
        permissions && permissionsVersion !== PERMISSIONS_VERSION
          ? expandLegacyPermissions(permissions)
          : permissions,
    };
  } catch {
    return null;
  }
}

export function writeSessionCookie(user: SessionUser) {
  document.cookie = `${config.sessionCookie}=${encodeSession(user)}; path=/; SameSite=Lax`;
}

export function writeApiTokenCookie(token: string) {
  document.cookie = `${config.apiTokenCookie}=${encodeURIComponent(token)}; path=/; SameSite=Lax`;
}

export function getApiToken(): string | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const prefix = `${config.apiTokenCookie}=`;
  const match = document.cookie
    .split(';')
    .map(part => part.trim())
    .find(part => part.startsWith(prefix));
  if (!match) {
    return null;
  }
  const value = match.slice(prefix.length);
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function clearSessionCookie() {
  document.cookie = `${config.sessionCookie}=; path=/; max-age=0`;
  document.cookie = `${config.apiTokenCookie}=; path=/; max-age=0`;
}
