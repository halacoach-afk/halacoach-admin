'use client';

import {useEffect, useState} from 'react';
import {
  getAppPromoSettings,
  getBillingSettings,
  getErrorLogRetentionSettings,
  getFeaturesSettings,
  getLeadsSettings,
  getMobileAppSettings,
  getNotificationPolicySettings,
  getSmsProviderSettings,
  getSupportContactSettings,
  isApiError,
  updateBillingSettings,
  updateErrorLogRetentionSettings,
  updateFeaturesSettings,
  updateLeadsSettings,
  updateSupportContactSettings,
  type AppPromoSettings,
  type FeaturesSettings,
  type MobileAppPolicySettings,
  type NotificationPolicySettings,
  type SessionUser,
  type SmsProviderSettings,
} from '@/api';
import {AppPromoSettingsSection} from '@/components/settings/AppPromoSettingsSection';
import {MobileAppSettingsSection} from '@/components/settings/MobileAppSettingsSection';
import {NotificationPolicySection} from '@/components/settings/NotificationPolicySection';
import {SmsProviderSection} from '@/components/settings/SmsProviderSection';
import {Button} from '@/components/ui/Button';
import {DataTable} from '@/components/ui/DataTable';
import {ErrorState} from '@/components/ui/ErrorState';
import {LoadingState} from '@/components/ui/LoadingState';
import {PageHeader} from '@/components/ui/PageHeader';
import {cn} from '@/lib/cn';
import {can} from '@/lib/permissions';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const tableInputClass =
  'h-9 w-full rounded-lg border border-border bg-background px-2.5 text-sm outline-none focus:border-primary';
const tableCellClass = 'flex h-9 items-center';
const actionButtonClass = 'w-[4.75rem] shrink-0 justify-center';

type FeatureFlagId = keyof FeaturesSettings;

type FeatureFlagDef = {
  id: FeatureFlagId;
  title: string;
  description: string;
};

/** Add new platform feature toggles here; wire matching keys on the features API. */
const FEATURE_FLAGS: FeatureFlagDef[] = [
  {
    id: 'onlinePlansEnabled',
    title: 'Personalized online plans',
    description:
      'When disabled, new personalized online training plans cannot be started. Existing personalized plans keep working.',
  },
];

/** Keep Features read-only in admin until this is turned off. */
const FEATURES_EDIT_LOCKED = true;

function TableCell({children, className}: {children: React.ReactNode; className?: string}) {
  return <div className={cn(tableCellClass, className)}>{children}</div>;
}

function FeatureSwitch({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange?: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors',
        checked ? 'bg-primary' : 'bg-muted',
        disabled ? 'cursor-default opacity-70' : 'cursor-pointer',
      )}>
      <span
        className={cn(
          'inline-block h-4 w-4 rounded-full bg-white shadow transition-transform',
          checked ? 'translate-x-6' : 'translate-x-1',
        )}
      />
    </button>
  );
}

export function SettingsScreen({actor}: {actor: SessionUser}) {
  const canWrite = can(actor, 'settings:write');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingBilling, setSavingBilling] = useState(false);
  const [savingLeads, setSavingLeads] = useState(false);
  const [savingLeadsVisibility, setSavingLeadsVisibility] = useState(false);
  const [savingErrorLogs, setSavingErrorLogs] = useState(false);
  const [savingFeatureId, setSavingFeatureId] = useState<FeatureFlagId | null>(null);
  const [editing, setEditing] = useState(false);
  const [editingBilling, setEditingBilling] = useState(false);
  const [editingLeads, setEditingLeads] = useState(false);
  const [editingLeadsVisibility, setEditingLeadsVisibility] = useState(false);
  const [editingErrorLogs, setEditingErrorLogs] = useState(false);
  const [editingFeatureId, setEditingFeatureId] = useState<FeatureFlagId | null>(null);
  const [draftFeatureValue, setDraftFeatureValue] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [supportEmail, setSupportEmail] = useState('');
  const [supportPhone, setSupportPhone] = useState('');
  const [draftEmail, setDraftEmail] = useState('');
  const [draftPhone, setDraftPhone] = useState('');
  const [vatPercent, setVatPercent] = useState(0);
  const [draftVatPercent, setDraftVatPercent] = useState('0');
  const [maxUnlocks, setMaxUnlocks] = useState(4);
  const [draftMaxUnlocks, setDraftMaxUnlocks] = useState('4');
  const [showOpenLeadsOnlyToNotified, setShowOpenLeadsOnlyToNotified] = useState(true);
  const [draftShowOpenLeadsOnlyToNotified, setDraftShowOpenLeadsOnlyToNotified] = useState(true);
  const [retentionDays, setRetentionDays] = useState(30);
  const [cleanupCycleHours, setCleanupCycleHours] = useState(24);
  const [draftRetentionDays, setDraftRetentionDays] = useState('30');
  const [draftCleanupCycleHours, setDraftCleanupCycleHours] = useState('24');
  const [lastCleanupAt, setLastCleanupAt] = useState<string | null>(null);
  const [features, setFeatures] = useState<FeaturesSettings>({
    onlinePlansEnabled: false,
  });
  const [notificationPolicy, setNotificationPolicy] =
    useState<NotificationPolicySettings | null>(null);
  const [mobileAppPolicy, setMobileAppPolicy] = useState<MobileAppPolicySettings | null>(
    null,
  );
  const [smsProvider, setSmsProvider] = useState<SmsProviderSettings | null>(null);
  const [appPromo, setAppPromo] = useState<AppPromoSettings | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [
        support,
        billing,
        leads,
        errorLogs,
        nextFeatures,
        nextNotifications,
        nextMobile,
        nextSms,
        nextPromo,
      ] = await Promise.all([
        getSupportContactSettings(),
        getBillingSettings(),
        getLeadsSettings(),
        getErrorLogRetentionSettings(),
        getFeaturesSettings(),
        getNotificationPolicySettings(),
        getMobileAppSettings(),
        getSmsProviderSettings(),
        getAppPromoSettings(),
      ]);
      setSupportEmail(support.supportEmail);
      setSupportPhone(support.supportPhone);
      setDraftEmail(support.supportEmail);
      setDraftPhone(support.supportPhone);
      setVatPercent(billing.vatPercent);
      setDraftVatPercent(String(billing.vatPercent));
      setMaxUnlocks(leads.maxUnlocks);
      setDraftMaxUnlocks(String(leads.maxUnlocks));
      setShowOpenLeadsOnlyToNotified(Boolean(leads.showOpenLeadsOnlyToNotified));
      setDraftShowOpenLeadsOnlyToNotified(Boolean(leads.showOpenLeadsOnlyToNotified));
      setRetentionDays(errorLogs.retentionDays);
      setCleanupCycleHours(errorLogs.cleanupCycleHours);
      setDraftRetentionDays(String(errorLogs.retentionDays));
      setDraftCleanupCycleHours(String(errorLogs.cleanupCycleHours));
      setLastCleanupAt(errorLogs.lastCleanupAt);
      setFeatures(nextFeatures);
      setNotificationPolicy(nextNotifications);
      setMobileAppPolicy(nextMobile);
      setSmsProvider(nextSms);
      setAppPromo(nextPromo);
      setEditing(false);
      setEditingBilling(false);
      setEditingLeads(false);
      setEditingLeadsVisibility(false);
      setEditingErrorLogs(false);
      setEditingFeatureId(null);
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Could not load settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const startEdit = () => {
    setDraftEmail(supportEmail);
    setDraftPhone(supportPhone);
    setEditing(true);
    setError(null);
  };

  const cancelEdit = () => {
    setDraftEmail(supportEmail);
    setDraftPhone(supportPhone);
    setEditing(false);
    setError(null);
  };

  const startBillingEdit = () => {
    setDraftVatPercent(String(vatPercent));
    setEditingBilling(true);
    setError(null);
  };

  const cancelBillingEdit = () => {
    setDraftVatPercent(String(vatPercent));
    setEditingBilling(false);
    setError(null);
  };

  const startLeadsEdit = () => {
    setDraftMaxUnlocks(String(maxUnlocks));
    setEditingLeads(true);
    setError(null);
  };

  const cancelLeadsEdit = () => {
    setDraftMaxUnlocks(String(maxUnlocks));
    setEditingLeads(false);
    setError(null);
  };

  const startLeadsVisibilityEdit = () => {
    setDraftShowOpenLeadsOnlyToNotified(showOpenLeadsOnlyToNotified);
    setEditingLeadsVisibility(true);
    setError(null);
  };

  const cancelLeadsVisibilityEdit = () => {
    setDraftShowOpenLeadsOnlyToNotified(showOpenLeadsOnlyToNotified);
    setEditingLeadsVisibility(false);
    setError(null);
  };

  const startFeatureEdit = (id: FeatureFlagId) => {
    if (FEATURES_EDIT_LOCKED) {
      return;
    }
    setDraftFeatureValue(Boolean(features[id]));
    setEditingFeatureId(id);
    setError(null);
  };

  const cancelFeatureEdit = () => {
    setEditingFeatureId(null);
    setError(null);
  };

  const startErrorLogsEdit = () => {
    setDraftRetentionDays(String(retentionDays));
    setDraftCleanupCycleHours(String(cleanupCycleHours));
    setEditingErrorLogs(true);
    setError(null);
  };

  const cancelErrorLogsEdit = () => {
    setDraftRetentionDays(String(retentionDays));
    setDraftCleanupCycleHours(String(cleanupCycleHours));
    setEditingErrorLogs(false);
    setError(null);
  };

  const save = async () => {
    if (!canWrite) {
      return;
    }
    const email = draftEmail.trim();
    const phone = draftPhone.trim();
    if (!EMAIL_RE.test(email)) {
      setError('Enter a valid support email.');
      return;
    }
    if (phone.length < 5) {
      setError('Enter a valid support phone number.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const next = await updateSupportContactSettings({
        supportEmail: email,
        supportPhone: phone,
      });
      setSupportEmail(next.supportEmail);
      setSupportPhone(next.supportPhone);
      setDraftEmail(next.supportEmail);
      setDraftPhone(next.supportPhone);
      setEditing(false);
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  };

  const saveBilling = async () => {
    if (!canWrite) {
      return;
    }
    const percent = Number(draftVatPercent);
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
      setError('VAT must be a number from 0 to 100.');
      return;
    }
    setSavingBilling(true);
    setError(null);
    try {
      const next = await updateBillingSettings({vatPercent: percent});
      setVatPercent(next.vatPercent);
      setDraftVatPercent(String(next.vatPercent));
      setEditingBilling(false);
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Could not save billing settings.');
    } finally {
      setSavingBilling(false);
    }
  };

  const saveLeads = async () => {
    if (!canWrite) {
      return;
    }
    const n = Number(draftMaxUnlocks);
    if (!Number.isFinite(n) || n < 1) {
      setError('Max unlocks must be at least 1.');
      return;
    }
    setSavingLeads(true);
    setError(null);
    try {
      const next = await updateLeadsSettings({maxUnlocks: Math.round(n)});
      setMaxUnlocks(next.maxUnlocks);
      setDraftMaxUnlocks(String(next.maxUnlocks));
      setShowOpenLeadsOnlyToNotified(Boolean(next.showOpenLeadsOnlyToNotified));
      setEditingLeads(false);
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Could not save leads settings.');
    } finally {
      setSavingLeads(false);
    }
  };

  const saveErrorLogs = async () => {
    if (!canWrite) {
      return;
    }
    const days = Number(draftRetentionDays);
    const hours = Number(draftCleanupCycleHours);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      setError('Retention must be a whole number of days from 1 to 365.');
      return;
    }
    if (!Number.isInteger(hours) || hours < 1 || hours > 720) {
      setError('Cleanup cycle must be a whole number of hours from 1 to 720.');
      return;
    }
    setSavingErrorLogs(true);
    setError(null);
    try {
      const next = await updateErrorLogRetentionSettings({
        retentionDays: days,
        cleanupCycleHours: hours,
      });
      setRetentionDays(next.retentionDays);
      setCleanupCycleHours(next.cleanupCycleHours);
      setDraftRetentionDays(String(next.retentionDays));
      setDraftCleanupCycleHours(String(next.cleanupCycleHours));
      setLastCleanupAt(next.lastCleanupAt);
      setEditingErrorLogs(false);
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Could not save error log settings.');
    } finally {
      setSavingErrorLogs(false);
    }
  };

  const saveLeadsVisibility = async () => {
    if (!canWrite) {
      return;
    }
    setSavingLeadsVisibility(true);
    setError(null);
    try {
      const next = await updateLeadsSettings({
        showOpenLeadsOnlyToNotified: draftShowOpenLeadsOnlyToNotified,
      });
      setMaxUnlocks(next.maxUnlocks);
      setDraftMaxUnlocks(String(next.maxUnlocks));
      setShowOpenLeadsOnlyToNotified(Boolean(next.showOpenLeadsOnlyToNotified));
      setDraftShowOpenLeadsOnlyToNotified(Boolean(next.showOpenLeadsOnlyToNotified));
      setEditingLeadsVisibility(false);
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Could not save leads settings.');
    } finally {
      setSavingLeadsVisibility(false);
    }
  };

  const saveFeature = async (id: FeatureFlagId) => {
    if (!canWrite || FEATURES_EDIT_LOCKED || savingFeatureId) {
      return;
    }
    setSavingFeatureId(id);
    setError(null);
    try {
      const next = await updateFeaturesSettings({[id]: draftFeatureValue});
      setFeatures(next);
      setEditingFeatureId(null);
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Could not update feature setting.');
    } finally {
      setSavingFeatureId(null);
    }
  };

  if (loading) {
    return <LoadingState label="Loading settings..." />;
  }

  if (error && !supportEmail && !supportPhone) {
    return <ErrorState body={error} onRetry={() => void load()} />;
  }

  const isEditing = canWrite && editing;
  const isBillingEditing = canWrite && editingBilling;
  const isLeadsEditing = canWrite && editingLeads;
  const isLeadsVisibilityEditing = canWrite && editingLeadsVisibility;
  const isErrorLogsEditing = canWrite && editingErrorLogs;
  const displayEmail = isEditing ? draftEmail : supportEmail;
  const displayPhone = isEditing ? draftPhone : supportPhone;

  return (
    <>
      <PageHeader
        title="Settings"
        actions={
          <Button variant="outline" size="sm" onClick={() => void load()}>
            Refresh
          </Button>
        }
      />

      {error ? (
        <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-destructive">{error}</p>
      ) : null}

      {!canWrite ? (
        <p className="mb-4 rounded-xl bg-primary-soft px-4 py-3 text-sm text-primary-deep">
          View only - settings require settings write access.
        </p>
      ) : null}

      <h2 className="mb-4 text-lg font-semibold text-foreground">Support contact</h2>
      <div className="mb-8">
        <DataTable
          columnHeaderClassNames={
            canWrite ? [undefined, undefined, 'text-right'] : undefined
          }
          columns={canWrite ? ['Email', 'WhatsApp', 'Actions'] : ['Email', 'WhatsApp']}>
          <tr
            className={cn(
              'border-b border-border last:border-0',
              isEditing && 'bg-primary-soft/30',
            )}>
            <td className="px-4 py-2">
              <TableCell>
                {isEditing ? (
                  <input
                    type="email"
                    className={tableInputClass}
                    value={displayEmail}
                    onChange={event => setDraftEmail(event.target.value)}
                    autoComplete="off"
                    disabled={saving}
                  />
                ) : (
                  <span className="font-medium text-foreground">{displayEmail}</span>
                )}
              </TableCell>
            </td>
            <td className="px-4 py-2">
              <TableCell>
                {isEditing ? (
                  <input
                    type="tel"
                    className={tableInputClass}
                    value={displayPhone}
                    onChange={event => setDraftPhone(event.target.value)}
                    autoComplete="off"
                    disabled={saving}
                  />
                ) : (
                  <span className="text-foreground">{displayPhone}</span>
                )}
              </TableCell>
            </td>
            {canWrite ? (
              <td className="px-4 py-2">
                <TableCell className="flex-nowrap justify-end gap-1">
                  {isEditing ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className={actionButtonClass}
                      disabled={saving}
                      onClick={cancelEdit}>
                      Cancel
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className={cn(actionButtonClass, 'invisible pointer-events-none')}
                      tabIndex={-1}
                      aria-hidden>
                      Cancel
                    </Button>
                  )}
                  {isEditing ? (
                    <Button
                      size="sm"
                      className={actionButtonClass}
                      disabled={saving}
                      onClick={() => void save()}>
                      {saving ? 'Saving...' : 'Save'}
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className={actionButtonClass}
                      onClick={startEdit}>
                      Edit
                    </Button>
                  )}
                </TableCell>
              </td>
            ) : null}
          </tr>
        </DataTable>
      </div>

      <h2 className="mb-4 text-lg font-semibold text-foreground">Features</h2>
      <div className="mb-8">
        <DataTable
          columnHeaderClassNames={canWrite ? [undefined, undefined, 'text-right'] : undefined}
          columns={canWrite ? ['Feature', 'Status', 'Actions'] : ['Feature', 'Status']}>
          {FEATURE_FLAGS.map(flag => {
            const enabled = Boolean(features[flag.id]);
            const isFeatureEditing = canWrite && editingFeatureId === flag.id;
            const savingThis = savingFeatureId === flag.id;
            const displayEnabled = isFeatureEditing ? draftFeatureValue : enabled;
            return (
              <tr
                key={flag.id}
                className={cn(
                  'border-b border-border last:border-0',
                  isFeatureEditing && 'bg-primary-soft/30',
                )}>
                <td className="px-4 py-3 align-middle">
                  <p className="font-medium text-foreground">{flag.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{flag.description}</p>
                </td>
                <td className="px-4 py-3 align-middle whitespace-nowrap">
                  {isFeatureEditing ? (
                    <FeatureSwitch
                      checked={displayEnabled}
                      disabled={savingThis}
                      label={`${displayEnabled ? 'Disable' : 'Enable'} ${flag.title}`}
                      onChange={() => setDraftFeatureValue(current => !current)}
                    />
                  ) : (
                    <span className="text-sm font-medium text-foreground">
                      {enabled ? 'Enabled' : 'Disabled'}
                    </span>
                  )}
                </td>
                {canWrite ? (
                  <td className="px-4 py-2">
                    <TableCell className="flex-nowrap justify-end gap-1">
                      {isFeatureEditing ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className={actionButtonClass}
                          disabled={savingThis}
                          onClick={cancelFeatureEdit}>
                          Cancel
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          className={cn(actionButtonClass, 'invisible pointer-events-none')}
                          tabIndex={-1}
                          aria-hidden>
                          Cancel
                        </Button>
                      )}
                      {isFeatureEditing ? (
                        <Button
                          size="sm"
                          className={actionButtonClass}
                          disabled={savingThis}
                          onClick={() => void saveFeature(flag.id)}>
                          {savingThis ? 'Saving...' : 'Save'}
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          className={actionButtonClass}
                          disabled={FEATURES_EDIT_LOCKED || savingFeatureId != null}
                          onClick={() => startFeatureEdit(flag.id)}>
                          Edit
                        </Button>
                      )}
                    </TableCell>
                  </td>
                ) : null}
              </tr>
            );
          })}
        </DataTable>
      </div>

      <h2 className="mb-4 text-lg font-semibold text-foreground">Billing</h2>
      <div className="mb-8">
        <DataTable
          columnHeaderClassNames={canWrite ? [undefined, 'text-right'] : undefined}
          columns={canWrite ? ['VAT (%)', 'Actions'] : ['VAT (%)']}>
          <tr
            className={cn(
              'border-b border-border last:border-0',
              isBillingEditing && 'bg-primary-soft/30',
            )}>
            <td className="px-4 py-2">
              <TableCell>
                {isBillingEditing ? (
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.01}
                    className={tableInputClass}
                    value={draftVatPercent}
                    onChange={event => setDraftVatPercent(event.target.value)}
                    disabled={savingBilling}
                  />
                ) : (
                  <span className="font-medium text-foreground">
                    {vatPercent}%
                  </span>
                )}
              </TableCell>
            </td>
            {canWrite ? (
              <td className="px-4 py-2">
                <TableCell className="flex-nowrap justify-end gap-1">
                  {isBillingEditing ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className={actionButtonClass}
                      disabled={savingBilling}
                      onClick={cancelBillingEdit}>
                      Cancel
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className={cn(actionButtonClass, 'invisible pointer-events-none')}
                      tabIndex={-1}
                      aria-hidden>
                      Cancel
                    </Button>
                  )}
                  {isBillingEditing ? (
                    <Button
                      size="sm"
                      className={actionButtonClass}
                      disabled={savingBilling}
                      onClick={() => void saveBilling()}>
                      {savingBilling ? 'Saving...' : 'Save'}
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className={actionButtonClass}
                      onClick={startBillingEdit}>
                      Edit
                    </Button>
                  )}
                </TableCell>
              </td>
            ) : null}
          </tr>
        </DataTable>
      </div>

      <h2 className="mb-4 text-lg font-semibold text-foreground">Leads</h2>
      <div className="mb-8">
        <DataTable
          columnHeaderClassNames={canWrite ? [undefined, undefined, 'text-right'] : undefined}
          columns={canWrite ? ['Setting', 'Value', 'Actions'] : ['Setting', 'Value']}>
          <tr
            className={cn(
              'border-b border-border',
              isLeadsEditing && 'bg-primary-soft/30',
            )}>
            <td className="px-4 py-3 align-middle">
              <p className="font-medium text-foreground">Max unlocks</p>
            </td>
            <td className="px-4 py-2">
              <TableCell>
                {isLeadsEditing ? (
                  <input
                    type="number"
                    min={1}
                    step={1}
                    className={tableInputClass}
                    value={draftMaxUnlocks}
                    onChange={event => setDraftMaxUnlocks(event.target.value)}
                    disabled={savingLeads}
                  />
                ) : (
                  <span className="font-medium text-foreground">{maxUnlocks}</span>
                )}
              </TableCell>
            </td>
            {canWrite ? (
              <td className="px-4 py-2">
                <TableCell className="flex-nowrap justify-end gap-1">
                  {isLeadsEditing ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className={actionButtonClass}
                      disabled={savingLeads}
                      onClick={cancelLeadsEdit}>
                      Cancel
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className={cn(actionButtonClass, 'invisible pointer-events-none')}
                      tabIndex={-1}
                      aria-hidden>
                      Cancel
                    </Button>
                  )}
                  {isLeadsEditing ? (
                    <Button
                      size="sm"
                      className={actionButtonClass}
                      disabled={savingLeads}
                      onClick={() => void saveLeads()}>
                      {savingLeads ? 'Saving...' : 'Save'}
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className={actionButtonClass}
                      onClick={startLeadsEdit}>
                      Edit
                    </Button>
                  )}
                </TableCell>
              </td>
            ) : null}
          </tr>
          <tr
            className={cn(
              'border-b border-border last:border-0',
              isLeadsVisibilityEditing && 'bg-primary-soft/30',
            )}>
            <td className="px-4 py-3 align-middle">
              <p className="font-medium text-foreground">
                Show open leads only to notified coaches
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                When enabled, open leads appear after a match notification.
              </p>
            </td>
            <td className="px-4 py-3 align-middle whitespace-nowrap">
              {isLeadsVisibilityEditing ? (
                <FeatureSwitch
                  checked={draftShowOpenLeadsOnlyToNotified}
                  disabled={savingLeadsVisibility}
                  label={`${draftShowOpenLeadsOnlyToNotified ? 'Disable' : 'Enable'} show open leads only to notified coaches`}
                  onChange={() =>
                    setDraftShowOpenLeadsOnlyToNotified(current => !current)
                  }
                />
              ) : (
                <span className="text-sm font-medium text-foreground">
                  {showOpenLeadsOnlyToNotified ? 'Enabled' : 'Disabled'}
                </span>
              )}
            </td>
            {canWrite ? (
              <td className="px-4 py-2">
                <TableCell className="flex-nowrap justify-end gap-1">
                  {isLeadsVisibilityEditing ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className={actionButtonClass}
                      disabled={savingLeadsVisibility}
                      onClick={cancelLeadsVisibilityEdit}>
                      Cancel
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className={cn(actionButtonClass, 'invisible pointer-events-none')}
                      tabIndex={-1}
                      aria-hidden>
                      Cancel
                    </Button>
                  )}
                  {isLeadsVisibilityEditing ? (
                    <Button
                      size="sm"
                      className={actionButtonClass}
                      disabled={savingLeadsVisibility}
                      onClick={() => void saveLeadsVisibility()}>
                      {savingLeadsVisibility ? 'Saving...' : 'Save'}
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className={actionButtonClass}
                      onClick={startLeadsVisibilityEdit}>
                      Edit
                    </Button>
                  )}
                </TableCell>
              </td>
            ) : null}
          </tr>
        </DataTable>
      </div>

      <h2 className="mb-4 text-lg font-semibold text-foreground">Error logs</h2>
      <div className="mb-8">
        <DataTable
          columnHeaderClassNames={canWrite ? [undefined, undefined, undefined, 'text-right'] : undefined}
          columns={
            canWrite
              ? ['Retention (days)', 'Cleanup cycle (hours)', 'Last cleanup', 'Actions']
              : ['Retention (days)', 'Cleanup cycle (hours)', 'Last cleanup']
          }>
          <tr
            className={cn(
              'border-b border-border last:border-0',
              isErrorLogsEditing && 'bg-primary-soft/30',
            )}>
            <td className="px-4 py-2">
              <TableCell>
                {isErrorLogsEditing ? (
                  <input
                    type="number"
                    min={1}
                    max={365}
                    step={1}
                    className={tableInputClass}
                    value={draftRetentionDays}
                    onChange={event => setDraftRetentionDays(event.target.value)}
                    disabled={savingErrorLogs}
                  />
                ) : (
                  <span className="font-medium text-foreground">{retentionDays}</span>
                )}
              </TableCell>
            </td>
            <td className="px-4 py-2">
              <TableCell>
                {isErrorLogsEditing ? (
                  <input
                    type="number"
                    min={1}
                    max={720}
                    step={1}
                    className={tableInputClass}
                    value={draftCleanupCycleHours}
                    onChange={event => setDraftCleanupCycleHours(event.target.value)}
                    disabled={savingErrorLogs}
                  />
                ) : (
                  <span className="font-medium text-foreground">{cleanupCycleHours}</span>
                )}
              </TableCell>
            </td>
            <td className="px-4 py-2">
              <TableCell>
                <span className="font-medium text-foreground">
                  {lastCleanupAt ? new Date(lastCleanupAt).toLocaleString() : '—'}
                </span>
              </TableCell>
            </td>
            {canWrite ? (
              <td className="px-4 py-2">
                <TableCell className="flex-nowrap justify-end gap-1">
                  {isErrorLogsEditing ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className={actionButtonClass}
                      disabled={savingErrorLogs}
                      onClick={cancelErrorLogsEdit}>
                      Cancel
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className={cn(actionButtonClass, 'invisible pointer-events-none')}
                      tabIndex={-1}
                      aria-hidden>
                      Cancel
                    </Button>
                  )}
                  {isErrorLogsEditing ? (
                    <Button
                      size="sm"
                      className={actionButtonClass}
                      disabled={savingErrorLogs}
                      onClick={() => void saveErrorLogs()}>
                      {savingErrorLogs ? 'Saving...' : 'Save'}
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className={actionButtonClass}
                      onClick={startErrorLogsEdit}>
                      Edit
                    </Button>
                  )}
                </TableCell>
              </td>
            ) : null}
          </tr>
        </DataTable>
      </div>

      {appPromo ? (
        <AppPromoSettingsSection
          settings={appPromo}
          canWrite={canWrite}
          onUpdated={setAppPromo}
          onError={message => setError(message || null)}
        />
      ) : null}

      {mobileAppPolicy ? (
        <MobileAppSettingsSection
          policy={mobileAppPolicy}
          canWrite={canWrite}
          onUpdated={setMobileAppPolicy}
          onError={setError}
        />
      ) : null}

      {smsProvider ? (
        <SmsProviderSection
          settings={smsProvider}
          canWrite={canWrite}
          onUpdated={setSmsProvider}
          onError={setError}
        />
      ) : null}

      {notificationPolicy ? (
        <NotificationPolicySection
          policy={notificationPolicy}
          canWrite={canWrite}
          onUpdated={setNotificationPolicy}
          onError={setError}
        />
      ) : null}
    </>
  );
}
