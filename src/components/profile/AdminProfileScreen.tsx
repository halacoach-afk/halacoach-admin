'use client';

import {
  useCallback,
  useEffect,
  useId,
  useState,
  type ReactNode,
} from 'react';
import {createPortal} from 'react-dom';
import {useRouter} from 'next/navigation';
import {
  Bell,
  Check,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  Pencil,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import {
  changeAdminPassword,
  getAdminProfile,
  isApiError,
  resendAdminEmailChange,
  updateAdminNotificationPrefs,
  updateAdminProfile,
  verifyAdminEmailChange,
  type AdminNotificationPrefs,
  type SessionUser,
} from '@/api';
import {Button} from '@/components/ui/Button';
import {ConfirmDialog} from '@/components/ui/ConfirmDialog';
import {PageHeader} from '@/components/ui/PageHeader';
import {UserAvatar} from '@/components/ui/UserAvatar';
import {useToast} from '@/components/ui/toast';
import {cn} from '@/lib/cn';
import {roleLabel} from '@/lib/helpers';
import {isPasswordPolicyValid, PASSWORD_MIN_LENGTH} from '@/lib/password-policy';
import {clearSessionCookie, writeSessionCookie} from '@/lib/session';

type AboutField = 'name' | 'email';

const PROFILE_MENU_LABEL_CLASS =
  'min-w-0 truncate text-sm font-medium leading-5 text-foreground';

const ABOUT_ICON_BTN_CLASS =
  'grid size-9 shrink-0 place-items-center rounded-full border border-border/60 bg-card text-primary shadow-[0_1px_3px_rgba(47,52,55,0.12)] transition-colors hover:bg-primary-soft active:scale-95 disabled:opacity-45 touch-manipulation';

const ABOUT_VALUE_CLASS =
  'mt-0.5 block w-full min-w-0 break-words text-sm font-bold leading-5 text-primary-deep';

const ABOUT_INLINE_INPUT_CLASS =
  'mt-0.5 block h-5 w-full min-w-0 border-0 bg-transparent p-0 text-sm font-bold leading-5 text-primary-deep outline-none ring-0 placeholder:font-medium placeholder:italic placeholder:text-muted-foreground focus:outline-none focus:ring-0';

const SHEET_INPUT_CLASS =
  'h-11 w-full rounded-xl border border-border bg-card px-3.5 text-sm text-foreground placeholder:text-muted-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20';

function formatDate(iso: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function SettingsRow({
  icon,
  title,
  subtitle,
  tone = 'primary',
  destructive,
  last,
  onPress,
}: {
  icon: ReactNode;
  title: string;
  subtitle?: string;
  tone?: 'primary' | 'coral';
  destructive?: boolean;
  last?: boolean;
  onPress?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      className={cn(
        'flex w-full items-center gap-3 p-4 text-start transition-colors hover:bg-primary-soft/40',
        !last && 'border-b border-border',
      )}>
      <span
        className={cn(
          'grid size-9 shrink-0 place-items-center rounded-lg',
          tone === 'coral' ? 'bg-destructive/10' : 'bg-primary-soft',
        )}>
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            'block truncate text-sm font-medium leading-5',
            destructive ? 'text-destructive' : 'text-foreground',
          )}>
          {title}
        </span>
        {subtitle ? (
          <span className="mt-0.5 block text-xs text-muted-foreground">{subtitle}</span>
        ) : null}
      </span>
      <ChevronRight
        className={cn(
          'size-5 shrink-0',
          destructive ? 'text-destructive' : 'text-muted-foreground',
        )}
        aria-hidden="true"
      />
    </button>
  );
}

function SettingsSheet({
  open,
  title,
  onClose,
  closeOnBackdrop = true,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  closeOnBackdrop?: boolean;
  children: ReactNode;
}) {
  const titleId = useId();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open || !mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center sm:items-center sm:p-4">
      {closeOnBackdrop ? (
        <button
          type="button"
          aria-label="Close"
          className="absolute inset-0 bg-foreground/40"
          onClick={onClose}
        />
      ) : (
        <div className="absolute inset-0 bg-foreground/40" aria-hidden="true" />
      )}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-10 flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-border bg-card shadow-xl sm:rounded-2xl">
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-border sm:hidden" />
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <h2 id={titleId} className="min-w-0 flex-1 break-words text-lg font-bold text-foreground">
            {title}
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="grid size-9 shrink-0 place-items-center rounded-full bg-muted/40 hover:bg-muted">
            <X className="size-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

function PasswordInput({
  id,
  value,
  onChange,
  placeholder,
  autoComplete,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoComplete: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={value}
        onChange={event => onChange(event.target.value)}
        className={cn(SHEET_INPUT_CLASS, 'pe-11')}
      />
      <button
        type="button"
        aria-label={visible ? 'Hide password' : 'Show password'}
        onClick={() => setVisible(v => !v)}
        className="absolute inset-y-0 end-0 grid w-11 place-items-center text-muted-foreground hover:text-foreground">
        {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

const PREF_ITEMS: Array<{
  key: 'push' | 'email';
  label: string;
  description: string;
  icon: ReactNode;
}> = [
  {
    key: 'push',
    label: 'Push notifications',
    description: 'Receive browser and device push alerts when items need attention.',
    icon: <Bell className="size-[18px] text-primary" strokeWidth={1.8} />,
  },
  {
    key: 'email',
    label: 'Email notifications',
    description: 'Receive periodic admin attention digest emails.',
    icon: <Mail className="size-[18px] text-primary" strokeWidth={1.8} />,
  },
];

export function AdminProfileScreen({initialUser}: {initialUser: SessionUser}) {
  const router = useRouter();
  const toast = useToast();

  const [user, setUser] = useState<SessionUser>(initialUser);
  const [lastLogin, setLastLogin] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<AdminNotificationPrefs>({
    inApp: true,
    email: true,
    push: true,
  });
  const [loading, setLoading] = useState(true);

  // About accordion & inline field editing (matches coach/client AccountDetailsForm)
  const [aboutOpen, setAboutOpen] = useState(false);
  const [editingField, setEditingField] = useState<AboutField | null>(null);
  const [draft, setDraft] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [savingField, setSavingField] = useState(false);

  // Notifications sheet
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [draftPrefs, setDraftPrefs] = useState<AdminNotificationPrefs>({
    inApp: true,
    email: true,
    push: true,
  });
  const [notificationsSaving, setNotificationsSaving] = useState(false);

  // Change password sheet
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSaving, setPasswordSaving] = useState(false);

  // Email change OTP verification sheet
  const [verifyEmailOpen, setVerifyEmailOpen] = useState(false);
  const [pendingEmail, setPendingEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const [otpResending, setOtpResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Logout confirm
  const [signOutOpen, setSignOutOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getAdminProfile();
      setUser(res.user);
      setPrefs(res.notificationPrefs);
      setLastLogin(res.lastLogin);
      writeSessionCookie(res.user);
    } catch (err) {
      toast.error(isApiError(err) ? err.message : 'Could not load profile.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (notificationsOpen) {
      setDraftPrefs(prefs);
    }
  }, [notificationsOpen, prefs]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown(prev => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const committedValue = (field: AboutField) =>
    field === 'name' ? user.name : user.email;

  const startEdit = (field: AboutField) => {
    setEditingField(field);
    setDraft(committedValue(field));
    setFieldError(undefined);
  };

  const cancelEdit = () => {
    setEditingField(null);
    setDraft('');
    setFieldError(undefined);
  };

  const saveField = async (field: AboutField) => {
    const trimmed = draft.trim();
    if (!trimmed) {
      setFieldError(field === 'name' ? 'Full name is required.' : 'Email address is required.');
      return;
    }
    if (field === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setFieldError('Please enter a valid email address.');
      return;
    }

    setSavingField(true);
    setFieldError(undefined);
    try {
      const payload = field === 'name' ? {name: trimmed} : {email: trimmed.toLowerCase()};
      const res = await updateAdminProfile(payload);
      setUser(res.user);
      writeSessionCookie(res.user);
      router.refresh();
      setEditingField(null);
      setDraft('');

      if (res.verificationRequired?.email) {
        setPendingEmail(res.verificationRequired.email);
        setOtpCode('');
        setOtpError(null);
        const seconds = Math.max(
          0,
          Math.ceil(
            (new Date(res.verificationRequired.resendAvailableAt).getTime() - Date.now()) / 1000,
          ),
        );
        setResendCooldown(Number.isFinite(seconds) ? seconds : 60);
        setVerifyEmailOpen(true);
        toast.success(`Verification code sent to ${res.verificationRequired.email}.`);
      } else {
        toast.success('Profile updated.');
      }
    } catch (err) {
      const message = isApiError(err) ? err.message : 'Could not update profile.';
      setFieldError(message);
      toast.error(message);
    } finally {
      setSavingField(false);
    }
  };

  const closeVerifyEmailSheet = useCallback(() => {
    setVerifyEmailOpen(false);
    setOtpCode('');
    setOtpError(null);
  }, []);

  const submitEmailOtp = async () => {
    const code = otpCode.trim();
    if (code.length < 6) {
      setOtpError('Please enter the 6-digit verification code.');
      return;
    }
    setOtpVerifying(true);
    setOtpError(null);
    try {
      const res = await verifyAdminEmailChange({email: pendingEmail, code});
      setUser(res.user);
      writeSessionCookie(res.user);
      router.refresh();
      closeVerifyEmailSheet();
      toast.success('Email updated.');
    } catch (err) {
      setOtpError(isApiError(err) ? err.message : 'Could not verify code.');
    } finally {
      setOtpVerifying(false);
    }
  };

  const resendEmailOtp = async () => {
    if (!pendingEmail || resendCooldown > 0 || otpResending) return;
    setOtpResending(true);
    setOtpError(null);
    try {
      const res = await resendAdminEmailChange({email: pendingEmail});
      const seconds = Math.max(
        0,
        Math.ceil((new Date(res.resendAvailableAt).getTime() - Date.now()) / 1000),
      );
      setResendCooldown(Number.isFinite(seconds) ? seconds : 60);
      toast.success(`Verification code resent to ${pendingEmail}.`);
    } catch (err) {
      setOtpError(isApiError(err) ? err.message : 'Could not resend code.');
    } finally {
      setOtpResending(false);
    }
  };

  const notificationsDirty =
    draftPrefs.email !== prefs.email || draftPrefs.push !== prefs.push;

  const saveNotifications = async () => {
    if (!notificationsDirty) return;
    setNotificationsSaving(true);
    try {
      const res = await updateAdminNotificationPrefs({
        push: draftPrefs.push,
        email: draftPrefs.email,
      });
      setPrefs(res.notificationPrefs);
      setNotificationsOpen(false);
      toast.success('Notification preferences saved.');
    } catch (err) {
      toast.error(isApiError(err) ? err.message : 'Could not save notification preferences.');
    } finally {
      setNotificationsSaving(false);
    }
  };

  const closePasswordSheet = useCallback(() => {
    setPasswordOpen(false);
    setCurrentPassword('');
    setPassword('');
    setConfirmPassword('');
    setPasswordError(null);
  }, []);

  const savePassword = async () => {
    if (!currentPassword.trim()) {
      setPasswordError('Please enter your current password.');
      return;
    }
    if (!isPasswordPolicyValid(password)) {
      setPasswordError(
        `Password must be at least ${PASSWORD_MIN_LENGTH} characters with uppercase, lowercase, a number, and a symbol.`,
      );
      return;
    }
    if (password !== confirmPassword) {
      setPasswordError('Passwords do not match.');
      return;
    }

    setPasswordSaving(true);
    setPasswordError(null);
    try {
      await changeAdminPassword({
        currentPassword,
        password,
        passwordConfirmation: confirmPassword,
      });
      toast.success('Password updated.');
      closePasswordSheet();
    } catch (err) {
      setPasswordError(isApiError(err) ? err.message : 'Could not update password.');
    } finally {
      setPasswordSaving(false);
    }
  };

  const aboutFields: Array<{key: AboutField; label: string; icon: ReactNode}> = [
    {key: 'name', label: 'Full name', icon: <UserRound className="size-4" />},
    {key: 'email', label: 'Email', icon: <Mail className="size-4" />},
  ];

  return (
    <div className="space-y-4 pb-8">
      <PageHeader title="Profile" />

      {/* Hero banner — matches coach/client profile */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-primary-deep via-primary to-[#1FA3A0] p-5 text-white shadow-[0_8px_24px_rgba(12,68,69,0.14)]">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -end-12 -top-[4.5rem] size-[11rem] rounded-full bg-white/10"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-14 -start-9 size-[8.75rem] rounded-full bg-white/10"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute end-[4.5rem] top-6 size-[7.5rem] rounded-full bg-white/15"
        />

        <div className="relative flex min-w-0 items-center gap-4">
          <UserAvatar
            name={user.name}
            className="size-16 rounded-full border-2 border-white/35 bg-white/15 text-lg text-white"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xl font-bold">{user.name}</p>
            <p className="mt-1 flex min-w-0 items-center gap-1.5 text-sm opacity-85">
              <Mail className="size-3.5 shrink-0" />
              <span className="min-w-0 truncate">{user.email}</span>
            </p>
            <p className="mt-1 flex min-w-0 items-center gap-1.5 text-sm opacity-85">
              <ShieldCheck className="size-3.5 shrink-0" />
              <span className="min-w-0 truncate">{roleLabel(user.role)}</span>
            </p>
            <p className="mt-1 flex min-w-0 items-center gap-1.5 text-sm opacity-85">
              <Clock className="size-3.5 shrink-0" />
              <span className="min-w-0 truncate">
                {loading && !lastLogin ? '…' : `Last login: ${formatDate(lastLogin)}`}
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* About accordion — matches coach/client ProfileAccordionSection + AccountDetailsForm */}
      <div className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
        <div className="overflow-hidden">
          <button
            type="button"
            id="admin-about-trigger"
            aria-expanded={aboutOpen}
            aria-controls="admin-about-panel"
            onClick={() => setAboutOpen(open => !open)}
            className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 p-4 text-start transition-colors hover:bg-primary-soft/40">
            <span
              aria-hidden="true"
              className="grid size-9 place-items-center rounded-lg bg-primary-soft text-primary">
              <UserRound className="size-5" strokeWidth={1.7} />
            </span>
            <span className={PROFILE_MENU_LABEL_CLASS}>About</span>
            <ChevronRight
              aria-hidden="true"
              className={cn(
                'size-5 text-muted-foreground transition-transform',
                aboutOpen && 'rotate-90',
              )}
            />
          </button>

          {aboutOpen ? (
            <div
              id="admin-about-panel"
              role="region"
              aria-labelledby="admin-about-trigger"
              className="min-w-0 border-t border-border px-3 pb-4 pt-3 sm:px-4">
              <div className="flex min-w-0 flex-wrap gap-2">
                {aboutFields.map(field => {
                  const isEditing = editingField === field.key;
                  const dimmed = editingField !== null && !isEditing;
                  const value = committedValue(field.key);
                  const dirty = isEditing && draft.trim() !== value.trim();
                  const canSave = dirty && !savingField;

                  return (
                    <div
                      key={field.key}
                      className={cn(
                        'relative flex w-full min-w-0 flex-col gap-2 overflow-visible rounded-xl bg-primary-soft p-3 ring-1 outline-none transition-[box-shadow,ring-color] md:flex-1 md:basis-[calc(50%-0.25rem)]',
                        isEditing
                          ? 'ring-2 ring-primary ring-offset-2 ring-offset-background'
                          : 'ring-transparent',
                      )}>
                      <div className={cn('flex min-w-0 items-start gap-2', dimmed && 'opacity-45')}>
                        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-card text-primary">
                          {field.icon}
                        </span>
                        <div className="min-w-0 flex-1 pe-20 pt-0.5">
                          <p className="truncate text-xs leading-4 text-muted-foreground">
                            {field.label}
                          </p>
                          {isEditing ? (
                            <>
                              <input
                                id={`admin-about-${field.key}`}
                                type={field.key === 'email' ? 'email' : 'text'}
                                autoComplete={field.key === 'email' ? 'email' : 'name'}
                                autoFocus
                                className={cn(
                                  ABOUT_INLINE_INPUT_CLASS,
                                  fieldError && 'text-destructive',
                                )}
                                value={draft}
                                onChange={event => {
                                  setDraft(event.target.value);
                                  setFieldError(undefined);
                                }}
                                onKeyDown={event => {
                                  if (event.key === 'Escape') {
                                    event.preventDefault();
                                    cancelEdit();
                                  }
                                  if (event.key === 'Enter') {
                                    event.preventDefault();
                                    void saveField(field.key);
                                  }
                                }}
                              />
                              {fieldError ? (
                                <span className="mt-1 block text-xs text-destructive">
                                  {fieldError}
                                </span>
                              ) : null}
                            </>
                          ) : (
                            <p className={ABOUT_VALUE_CLASS}>{value}</p>
                          )}
                        </div>
                      </div>

                      {!dimmed ? (
                        <div className="absolute end-3 top-3 z-10 flex items-center justify-end gap-1.5">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                aria-label="Cancel"
                                title="Cancel"
                                disabled={savingField}
                                onClick={cancelEdit}
                                className={ABOUT_ICON_BTN_CLASS}>
                                <X className="size-4" strokeWidth={2.25} />
                              </button>
                              <button
                                type="button"
                                aria-label={savingField ? 'Saving' : 'Save'}
                                title={savingField ? 'Saving' : 'Save'}
                                disabled={!canSave}
                                onClick={() => void saveField(field.key)}
                                className={ABOUT_ICON_BTN_CLASS}>
                                {savingField ? (
                                  <Loader2 className="size-4 animate-spin" strokeWidth={2.25} />
                                ) : (
                                  <Check className="size-4" strokeWidth={2.25} />
                                )}
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              aria-label={`Edit ${field.label}`}
                              title={`Edit ${field.label}`}
                              onClick={() => startEdit(field.key)}
                              className={ABOUT_ICON_BTN_CLASS}>
                              <Pencil className="size-4" strokeWidth={2.25} />
                            </button>
                          )}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* Preferences card — matches ClientSettingsScreen */}
      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
        <SettingsRow
          icon={<Bell className="size-[18px] text-primary" strokeWidth={1.8} />}
          title="Notification Preferences"
          last
          onPress={() => setNotificationsOpen(true)}
        />
      </section>

      {/* Account security & session card — matches ClientSettingsScreen */}
      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
        <SettingsRow
          icon={<KeyRound className="size-[18px] text-primary" strokeWidth={1.8} />}
          title="Change Password"
          onPress={() => {
            setCurrentPassword('');
            setPassword('');
            setConfirmPassword('');
            setPasswordError(null);
            setPasswordOpen(true);
          }}
        />
        <SettingsRow
          icon={<LogOut className="size-[18px] text-destructive" strokeWidth={1.8} />}
          tone="coral"
          destructive
          title="Logout"
          last
          onPress={() => setSignOutOpen(true)}
        />
      </section>

      {/* Notifications sheet — matches ClientSettingsScreen */}
      <SettingsSheet
        open={notificationsOpen}
        title="Notification Preferences"
        onClose={() => setNotificationsOpen(false)}>
        <p className="px-4 pt-4 text-sm text-muted-foreground">
          Choose how you want to receive admin attention alerts and digests.
        </p>
        <div className="px-1 py-2">
          {PREF_ITEMS.map((item, index) => {
            const checked = Boolean(draftPrefs[item.key]);
            return (
              <div
                key={item.key}
                className={cn(
                  'flex items-center gap-3 px-3 py-3',
                  index < PREF_ITEMS.length - 1 && 'border-b border-border',
                )}>
                <span className="grid size-9 shrink-0 place-items-center text-primary">
                  {item.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-foreground">{item.label}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{item.description}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  aria-label={item.label}
                  onClick={() =>
                    setDraftPrefs(prev => ({...prev, [item.key]: !prev[item.key]}))
                  }
                  className={cn(
                    'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                    checked ? 'bg-primary' : 'bg-muted-foreground/30',
                  )}>
                  <span
                    className={cn(
                      'inline-block size-5 transform rounded-full bg-white shadow transition-transform',
                      checked ? 'translate-x-5' : 'translate-x-0.5',
                    )}
                  />
                </button>
              </div>
            );
          })}
        </div>
        <div className="flex gap-3 px-4 pb-4 pt-2">
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            disabled={notificationsSaving}
            onClick={() => setNotificationsOpen(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            className="flex-1"
            disabled={notificationsSaving || !notificationsDirty}
            onClick={() => void saveNotifications()}>
            {notificationsSaving ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
      </SettingsSheet>

      {/* Change password sheet — matches ClientSettingsScreen */}
      <SettingsSheet
        open={passwordOpen}
        title="Change Password"
        onClose={closePasswordSheet}>
        <div className="space-y-4 px-4 py-4">
          <div className="space-y-1.5">
            <label
              htmlFor="admin-current-password"
              className="block text-sm font-medium text-foreground">
              Current password
            </label>
            <PasswordInput
              id="admin-current-password"
              autoComplete="current-password"
              placeholder="Enter current password"
              value={currentPassword}
              onChange={value => {
                setCurrentPassword(value);
                setPasswordError(null);
              }}
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="admin-new-password"
              className="block text-sm font-medium text-foreground">
              New password
            </label>
            <PasswordInput
              id="admin-new-password"
              autoComplete="new-password"
              placeholder="Enter new password"
              value={password}
              onChange={value => {
                setPassword(value);
                setPasswordError(null);
              }}
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="admin-confirm-password"
              className="block text-sm font-medium text-foreground">
              Confirm new password
            </label>
            <PasswordInput
              id="admin-confirm-password"
              autoComplete="new-password"
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={value => {
                setConfirmPassword(value);
                setPasswordError(null);
              }}
            />
            <p className="pt-1 text-xs text-muted-foreground">
              Use at least {PASSWORD_MIN_LENGTH} characters with uppercase, lowercase, a number, and
              a symbol.
            </p>
          </div>
          {passwordError ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {passwordError}
            </p>
          ) : null}
          <Button
            type="button"
            className="w-full"
            disabled={passwordSaving}
            onClick={() => void savePassword()}>
            {passwordSaving ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
      </SettingsSheet>

      {/* Email OTP verification sheet — matches ContactVerifySheet */}
      <SettingsSheet
        open={verifyEmailOpen}
        title="Verify your contact details"
        closeOnBackdrop={false}
        onClose={closeVerifyEmailSheet}>
        <div className="p-4">
          <div className="grid gap-3 rounded-xl border border-border bg-card p-3.5">
            <p className="truncate text-xs text-muted-foreground" title={pendingEmail}>
              Please enter the code sent to {pendingEmail}
            </p>
            <div className="grid gap-1.5">
              <label
                htmlFor="admin-email-otp"
                className="text-sm font-semibold text-foreground">
                Please enter code
              </label>
              <input
                id="admin-email-otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="******"
                value={otpCode}
                onChange={event => {
                  setOtpCode(event.target.value.replace(/\D/g, '').slice(0, 6));
                  setOtpError(null);
                }}
                onKeyDown={event => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    void submitEmailOtp();
                  }
                }}
                className={cn(SHEET_INPUT_CLASS, 'text-center font-mono text-lg tracking-[0.35em]')}
              />
            </div>
            {otpError ? (
              <p role="alert" className="text-sm font-medium text-destructive">
                {otpError}
              </p>
            ) : null}
            <Button
              type="button"
              className="w-full"
              disabled={otpVerifying || otpCode.trim().length < 6}
              onClick={() => void submitEmailOtp()}>
              {otpVerifying ? 'Verifying…' : 'Verify'}
            </Button>
            {resendCooldown > 0 ? (
              <p className="text-center text-sm text-muted-foreground">
                Resend code in {resendCooldown}s
              </p>
            ) : (
              <p className="text-center text-sm text-muted-foreground">
                Didn&apos;t receive the code?{' '}
                <button
                  type="button"
                  disabled={otpResending}
                  onClick={() => void resendEmailOtp()}
                  className="font-semibold text-primary underline-offset-2 hover:underline disabled:opacity-50">
                  {otpResending ? 'Resending…' : 'Resend code'}
                </button>
              </p>
            )}
          </div>
        </div>
      </SettingsSheet>

      {/* Logout confirmation dialog */}
      <ConfirmDialog
        open={signOutOpen}
        title="Logout?"
        body="You can login again anytime with your account details."
        confirmLabel="Logout"
        destructive
        onClose={() => setSignOutOpen(false)}
        onConfirm={() => {
          setSignOutOpen(false);
          clearSessionCookie();
          router.replace('/login');
          router.refresh();
        }}
      />
    </div>
  );
}
