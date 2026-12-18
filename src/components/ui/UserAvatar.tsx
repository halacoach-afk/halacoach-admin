'use client';

import {useEffect, useState} from 'react';
import {config} from '@/lib/config';

const failedAvatarUrls = new Set<string>();

function resolveAvatarUrl(avatarUrl: string): string {
  if (/^https?:\/\//i.test(avatarUrl)) {
    return avatarUrl;
  }
  const apiOrigin = config.apiBaseUrl.replace(/\/api(?:\/admin)?\/?$/, '');
  return `${apiOrigin}${avatarUrl.startsWith('/') ? avatarUrl : `/${avatarUrl}`}`;
}

export function UserAvatar({
  name,
  avatarUrl,
  className,
}: {
  name: string;
  avatarUrl?: string | null;
  className?: string;
}) {
  const candidateSrc = avatarUrl ? resolveAvatarUrl(avatarUrl) : null;
  const [failed, setFailed] = useState(() =>
    candidateSrc ? failedAvatarUrls.has(candidateSrc) : false,
  );

  useEffect(() => {
    setFailed(candidateSrc ? failedAvatarUrls.has(candidateSrc) : false);
  }, [candidateSrc]);

  const src = !failed ? candidateSrc : null;

  if (src) {
    return (
      <img
        src={src}
        alt=""
        decoding="sync"
        onError={event => {
          event.currentTarget.style.display = 'none';
          failedAvatarUrls.add(src);
          setFailed(true);
        }}
        className={`size-8 shrink-0 rounded-lg border border-border bg-primary-soft object-cover${className ? ` ${className}` : ''}`}
      />
    );
  }

  const initials =
    name
      .split(/\s+/)
      .map(part => part[0])
      .filter(Boolean)
      .slice(0, 2)
      .join('')
      .toUpperCase() || '?';

  return (
    <span
      aria-hidden="true"
      className={`grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-primary-soft text-xs font-semibold text-primary${className ? ` ${className}` : ''}`}>
      {initials}
    </span>
  );
}
