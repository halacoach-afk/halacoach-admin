'use client';

import {useEffect, useMemo, useState, type Dispatch, type SetStateAction} from 'react';
import {
  isApiError,
  type CreditsOverview,
  type SessionUser,
} from '@/api';
import {
  createCreditPackage,
  createPromoCode,
  listCreditBenefits,
  listCreditPackages,
  listPromoCodes,
  updateCreditPackage,
  updatePromoCode,
} from '@/lib/apis';
import {request} from '@/lib/request';
import type {
  CreditBenefit,
  CreditPackage,
  CreditPackageBadge,
  CreditPackageType,
  PromoBenefitType,
  PromoCode,
} from '@/api/types';
import {Badge} from '@/components/ui/Badge';
import {Button} from '@/components/ui/Button';
import {Card} from '@/components/ui/Card';
import {ConfirmDialog} from '@/components/ui/ConfirmDialog';
import {DataTable} from '@/components/ui/DataTable';
import {LoadingState} from '@/components/ui/LoadingState';
import {PageHeader} from '@/components/ui/PageHeader';
import {CreditBenefitsPanel} from '@/components/credits/CreditBenefitsPanel';
import {formatAed, formatPromoBenefit, VAT_RATE} from '@/lib/credit-utils';
import {cn} from '@/lib/cn';
import {can} from '@/lib/permissions';

type CreditPackageDraft = {
  name: string;
  type: CreditPackageType;
  credits: string;
  price: string;
  badge: CreditPackageBadge | '';
  purchaseLimit: number | null;
  maxPurchases: string;
  benefitIds: number[];
};

type PromoDraft = {
  code: string;
  benefitType: PromoBenefitType | '';
  benefitValue: string;
};

const PROMO_BENEFIT_OPTIONS: {value: PromoBenefitType; label: string}[] = [
  {value: 'percent_off', label: 'Percentage off'},
  {value: 'fixed_off', label: 'Fixed amount (AED)'},
  {value: 'bonus_credits', label: 'Bonus credits'},
];

const emptyCreditPackageForm: CreditPackageDraft = {
  name: '',
  type: 'one_time',
  credits: '',
  price: '',
  badge: '',
  purchaseLimit: null,
  maxPurchases: '',
  benefitIds: [],
};

function benefitsForPlanType(catalog: CreditBenefit[], planType: CreditPackageType) {
  if (planType === 'one_time') {
    return catalog.filter(
      b =>
        b.type === 'founding_badge' || b.type === 'free_unlocks' || b.type === 'auto_grant',
    );
  }
  return catalog;
}

function benefitLabel(benefit: {type: string; value?: number | null}) {
  if (benefit.type === 'founding_badge') return 'Founding Badge';
  if (benefit.type === 'auto_grant') return 'Auto grant on verification';
  if (benefit.type === 'free_unlocks') {
    const n = benefit.value ?? 0;
    return `${n} complimentary unlock${n === 1 ? '' : 's'}`;
  }
  if (benefit.value == null) return '—';
  return `${benefit.value}% unlock discount`;
}

function AssignedBenefitsList({pack}: {pack: CreditPackage}) {
  const rows = pack.benefits ?? [];
  if (!rows.length) return <span>—</span>;
  return (
    <ul className="m-0 flex list-none flex-col gap-1 p-0">
      {rows.map(benefit => (
        <li key={benefit.id} className="flex gap-1.5">
          <span aria-hidden className="shrink-0 text-muted-foreground">
            –
          </span>
          <span>{benefitLabel(benefit)}</span>
        </li>
      ))}
    </ul>
  );
}
const emptyPromoForm: PromoDraft = {code: '', benefitType: '', benefitValue: ''};

function promoDraftFromPromo(promo: PromoCode): PromoDraft {
  const benefitType = promo.benefitType ?? 'percent_off';
  const benefitValue = promo.benefitValue ?? 0;
  return {
    code: promo.code,
    benefitType,
    benefitValue:
      benefitType === 'percent_off'
        ? String(Math.round(benefitValue * 100))
        : String(benefitValue),
  };
}

function parsePromoDraft(
  draft: PromoDraft,
):
  | {code: string; benefitType: PromoBenefitType; benefitValue: number}
  | {error: string} {
  const code = draft.code.trim().toUpperCase();
  if (!code) {
    return {error: 'Promo code cannot be empty.'};
  }
  if (!draft.benefitType) {
    return {error: 'Select a benefit type.'};
  }
  const benefitType = draft.benefitType;
  const raw = Number(draft.benefitValue);
  if (!Number.isFinite(raw) || draft.benefitValue.trim() === '') {
    return {error: 'Enter a valid benefit value.'};
  }
  if (benefitType === 'percent_off') {
    if (raw <= 0 || raw > 100) {
      return {error: 'Discount must be greater than 0% and at most 100%.'};
    }
    return {code, benefitType, benefitValue: raw / 100};
  }
  if (benefitType === 'fixed_off') {
    if (raw <= 0) {
      return {error: 'Fixed discount must be greater than zero.'};
    }
    return {code, benefitType, benefitValue: raw};
  }
  if (!Number.isInteger(raw) || raw < 1) {
    return {error: 'Bonus credits must be at least 1.'};
  }
  return {code, benefitType, benefitValue: raw};
}

function isPromoDraftValid(draft: PromoDraft): boolean {
  return !('error' in parsePromoDraft(draft));
}

function promoBenefitInputProps(benefitType: PromoBenefitType | '') {
  switch (benefitType) {
    case 'percent_off':
      return {min: 0.01, max: 100, placeholder: '15'};
    case 'fixed_off':
      return {min: 1, placeholder: '15'};
    case 'bonus_credits':
      return {min: 1, placeholder: '15'};
    default:
      return {min: 1, placeholder: '15'};
  }
}

const tableInputClass =
  'h-9 w-full rounded-lg border border-border bg-background px-2.5 text-sm outline-none focus:border-primary';
const tableSelectClass =
  'h-9 w-full rounded-lg border border-border bg-background px-2.5 text-sm outline-none focus:border-primary';
const creditPackageTableCellClass = 'flex h-9 items-center';
const creditPackageActionButtonClass = 'w-[4.75rem] shrink-0 justify-center';
const creditPackageDeleteButtonClass = 'min-w-[5.5rem] shrink-0 justify-center';
const creditPackageAddButtonClass = cn(
  creditPackageActionButtonClass,
  'transform-gpu disabled:opacity-100 disabled:bg-primary-soft disabled:text-primary',
);

const PURCHASE_LIMIT_OPTIONS: {value: string; label: string; limit: number | null}[] = [
  {value: 'unlimited', label: 'Unlimited', limit: null},
  {value: '1', label: '1', limit: 1},
];

function purchaseLimitLabel(limit: number | null): string {
  if (limit == null || limit < 1) return 'Unlimited';
  const known = PURCHASE_LIMIT_OPTIONS.find(option => option.limit === limit);
  if (known) return known.label;
  return String(limit);
}

function normalizeDraftPurchaseLimit(raw: unknown): number | null {
  if (raw == null || raw === '' || raw === 'unlimited') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return null;
  return Math.round(n);
}

function PurchaseLimitCell({
  purchaseLimit,
  editing,
  onChange,
}: {
  purchaseLimit: number | null;
  editing: boolean;
  onChange?: (next: number | null) => void;
}) {
  const limit = normalizeDraftPurchaseLimit(purchaseLimit);
  if (editing && onChange) {
    const selectValue =
      PURCHASE_LIMIT_OPTIONS.find(option => option.limit === limit)?.value ??
      (limit == null ? 'unlimited' : String(limit));
    const options =
      PURCHASE_LIMIT_OPTIONS.some(option => option.limit === limit) || limit == null
        ? PURCHASE_LIMIT_OPTIONS
        : [...PURCHASE_LIMIT_OPTIONS, {value: String(limit), label: String(limit), limit}];
    return (
      <select
        className={tableSelectClass}
        value={selectValue}
        aria-label="Purchase limit"
        onChange={e => {
          const selected = options.find(option => option.value === e.target.value);
          onChange(selected?.limit ?? null);
        }}>
        {options.map(option => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    );
  }

  if (limit != null && limit >= 1) {
    return <span className="text-sm">{purchaseLimitLabel(limit)}</span>;
  }

  return <span className="text-sm text-muted-foreground">Unlimited</span>;
}

function normalizeDraftMaxPurchases(raw: unknown): string {
  if (raw == null || raw === '') return '';
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return '';
  return String(Math.round(n));
}

function parseMaxPurchasesInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 1) return null;
  return Math.round(n);
}

function MaxPurchasesCell({
  maxPurchases,
  editing,
  onChange,
}: {
  maxPurchases: string;
  editing: boolean;
  onChange?: (next: string) => void;
}) {
  const parsed = parseMaxPurchasesInput(maxPurchases);
  if (editing && onChange) {
    return (
      <input
        className={tableInputClass}
        type="number"
        min={1}
        inputMode="numeric"
        placeholder="Unlimited"
        aria-label="Max purchases"
        value={maxPurchases}
        onChange={e => onChange(e.target.value)}
      />
    );
  }

  if (parsed != null) {
    return <span className="text-sm">{parsed}</span>;
  }

  return <span className="text-sm text-muted-foreground">Unlimited</span>;
}

function CreditPackageTableCell({children, className}: {children: React.ReactNode; className?: string}) {
  return <div className={cn(creditPackageTableCellClass, className)}>{children}</div>;
}

function CatalogActions({
  isEditing,
  saving,
  active,
  toggling,
  onCancel,
  onSave,
  onEdit,
  onToggleActive,
}: {
  isEditing: boolean;
  saving: boolean;
  active: boolean;
  toggling?: boolean;
  onCancel: () => void;
  onSave: () => void;
  onEdit: () => void;
  onToggleActive: () => void;
}) {
  return (
    <CreditPackageTableCell className="flex-nowrap justify-end gap-1">
      {isEditing ? (
        <Button size="sm" variant="outline" className={creditPackageActionButtonClass} onClick={onCancel}>
          Cancel
        </Button>
      ) : (
        <Button
          size="sm"
          variant="outline"
          className={cn(creditPackageActionButtonClass, 'invisible pointer-events-none max-md:hidden')}
          tabIndex={-1}
          aria-hidden>
          Cancel
        </Button>
      )}
      {isEditing ? (
        <Button size="sm" className={creditPackageActionButtonClass} disabled={saving} onClick={onSave}>
          {saving ? 'Saving...' : 'Save'}
        </Button>
      ) : (
        <Button size="sm" variant="outline" className={creditPackageActionButtonClass} onClick={onEdit}>
          Edit
        </Button>
      )}
      <Button
        size="sm"
        variant={active ? 'danger' : 'outline'}
        className={creditPackageDeleteButtonClass}
        disabled={toggling || isEditing}
        onClick={onToggleActive}>
        {toggling ? '…' : active ? 'Disable' : 'Enable'}
      </Button>
    </CreditPackageTableCell>
  );
}

export function CreditsScreen({actor}: {actor: SessionUser}) {
  const canWrite = can(actor, 'credits:write');
  const [overview, setOverview] = useState<CreditsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [packages, setPackages] = useState<{items: CreditPackage[]; isLoading: boolean; error: string | null}>({
    items: [],
    isLoading: true,
    error: null,
  });
  const [promos, setPromos] = useState<{items: PromoCode[]; isLoading: boolean; error: string | null}>({
    items: [],
    isLoading: true,
    error: null,
  });
  const [creditPackageDrafts, setCreditPackageDrafts] = useState<Record<number, CreditPackageDraft>>({});
  const [oneTimePackageForm, setOneTimePackageForm] = useState<CreditPackageDraft>({
    ...emptyCreditPackageForm,
    type: 'one_time',
  });
  const [membershipPackageForm, setMembershipPackageForm] = useState<CreditPackageDraft>({
    ...emptyCreditPackageForm,
    type: 'membership',
  });
  const [creditPackageError, setCreditPackageError] = useState<string | null>(null);
  const [savingCreditPackage, setSavingCreditPackage] = useState<number | null>(null);
  const [creatingCreditPackage, setCreatingCreditPackage] = useState(false);
  const [editingCreditPackageId, setEditingCreditPackageId] = useState<number | null>(null);
  const [promoDrafts, setPromoDrafts] = useState<Record<number, PromoDraft>>({});
  const [promoForm, setPromoForm] = useState<PromoDraft>(emptyPromoForm);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [savingPromo, setSavingPromo] = useState<number | null>(null);
  const [creatingPromo, setCreatingPromo] = useState(false);
  const [editingPromoId, setEditingPromoId] = useState<number | null>(null);
  const [benefitCatalog, setBenefitCatalog] = useState<CreditBenefit[]>([]);
  const [togglingActiveId, setTogglingActiveId] = useState<string | null>(null);
  const [pendingToggle, setPendingToggle] = useState<
    | {kind: 'package'; id: number; name: string; nextActive: boolean}
    | {kind: 'promo'; id: number; name: string; nextActive: boolean}
    | null
  >(null);

  const loadPackages = async () => {
    setPackages(s => ({...s, isLoading: true, error: null}));
    try {
      const items = await listCreditPackages();
      setPackages({items, isLoading: false, error: null});
      setCreditPackageDrafts(
        Object.fromEntries(
          items.map(pkg => [
            pkg.id,
            {
              name: pkg.name,
              type: pkg.type ?? 'one_time',
              credits: String(pkg.credits),
              price: String(pkg.price),
              badge: pkg.badge ?? '',
              purchaseLimit: normalizeDraftPurchaseLimit(pkg.purchaseLimit),
              maxPurchases: normalizeDraftMaxPurchases(pkg.maxPurchases),
              benefitIds: (pkg.benefits ?? []).map(b => b.id),
            },
          ]),
        ),
      );
    } catch (err) {
      setPackages(s => ({...s, isLoading: false, error: isApiError(err) ? err.message : 'Could not load packages.'}));
    }
  };

  const loadBenefitCatalog = async () => {
    try {
      setBenefitCatalog(await listCreditBenefits());
    } catch {
      // optional for assignment UI
    }
  };

  const loadPromos = async () => {
    setPromos(s => ({...s, isLoading: true, error: null}));
    try {
      const items = await listPromoCodes();
      setPromos({items, isLoading: false, error: null});
      setPromoDrafts(Object.fromEntries(items.map(promo => [promo.id, promoDraftFromPromo(promo)])));
    } catch (err) {
      setPromos(s => ({...s, isLoading: false, error: isApiError(err) ? err.message : 'Could not load promo codes.'}));
    }
  };

  const loadMeta = async () => {
    setLoading(true);
    setError(null);
    try {
      const meta = await request<Omit<CreditsOverview, 'packs' | 'promos'>>(
        '/v1/credits-meta?page=1&perPage=1',
      );
      setOverview({...meta, packs: [], promos: []});
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Could not load credits module.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPackages();
    void loadPromos();
    void loadMeta();
    void loadBenefitCatalog();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initial catalog + VAT load
  }, []);

  const oneTimePackages = useMemo(
    () => packages.items.filter(pack => (pack.type ?? 'one_time') === 'one_time'),
    [packages.items],
  );
  const membershipPackages = useMemo(
    () => packages.items.filter(pack => pack.type === 'membership'),
    [packages.items],
  );
  const vatRate = overview?.vatRate ?? VAT_RATE;
  const showVat = vatRate > 0;

  const renderPackageCatalog = (
    type: CreditPackageType,
    items: CreditPackage[],
    form: CreditPackageDraft,
    setForm: Dispatch<SetStateAction<CreditPackageDraft>>,
    namePlaceholder: string,
    pricePlaceholder: string,
  ) => {
    const showPurchaseLimit = true;
    const showMaxPurchases = true;
    const assignableBenefits = benefitsForPlanType(benefitCatalog, type);
    // Name, Credits, Price, Benefits, Badge, Status (+ optional cols + Actions)
    const baseWrite = canWrite ? (showVat ? 8 : 7) : showVat ? 7 : 6;
    const effectiveColSpan =
      baseWrite + (showPurchaseLimit ? 1 : 0) + (showMaxPurchases ? 1 : 0);
    const priceLabel = showVat ? 'Price (excl. VAT)' : 'Price';
    const columns = [
      'Name',
      'Credits',
      priceLabel,
      'Benefits',
      'Badge',
      ...(showPurchaseLimit ? ['Purchase limit'] : []),
      ...(showMaxPurchases ? ['Max purchases'] : []),
      ...(showVat ? ['Incl. VAT'] : []),
      'Status',
      ...(canWrite ? ['Actions'] : []),
    ];
    return (
      <div className="mb-8">
        <DataTable
          columnHeaderClassNames={
            canWrite
              ? [...Array(columns.length - 1).fill(undefined), 'text-right']
              : undefined
          }
          columns={columns}>
          {packages.isLoading && items.length === 0 ? (
            <tr>
              <td colSpan={effectiveColSpan} className="px-4 py-8 text-center">
                <div className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-border border-t-primary" />
              </td>
            </tr>
          ) : null}
          {packages.error ? (
            <tr>
              <td colSpan={effectiveColSpan} className="px-4 py-6 text-center">
                <p className="mb-2 text-sm text-destructive">{packages.error}</p>
                <button
                  className="text-xs text-primary underline"
                  onClick={() => void loadPackages()}>
                  Retry
                </button>
              </td>
            </tr>
          ) : null}
          {!packages.isLoading && !packages.error && items.length === 0 ? (
            <tr>
              <td colSpan={effectiveColSpan} className="px-4 py-6 text-center text-sm text-muted-foreground">
                No {type === 'membership' ? 'membership plans' : 'credit packages'} yet.
              </td>
            </tr>
          ) : null}
          {items.map(pack => {
            const draft = creditPackageDrafts[pack.id] ?? {
              name: pack.name,
              type: pack.type ?? type,
              credits: String(pack.credits),
              price: String(pack.price),
              badge: pack.badge ?? '',
              purchaseLimit: normalizeDraftPurchaseLimit(pack.purchaseLimit),
              maxPurchases: normalizeDraftMaxPurchases(pack.maxPurchases),
              benefitIds: (pack.benefits ?? []).map(b => b.id),
            };
            const isEditing = canWrite && editingCreditPackageId === pack.id;
            const displayPrice = Number(isEditing ? draft.price : pack.price);
            const inclVat = Number.isFinite(displayPrice)
              ? formatAed(displayPrice * (1 + vatRate))
              : '-';

            return (
              <tr
                key={pack.id}
                className={cn(
                  'border-b border-border last:border-0',
                  !pack.active && 'bg-muted/30',
                  isEditing && 'bg-primary-soft/30',
                )}>
                <td className="px-4 py-2">
                  <CreditPackageTableCell>
                    {isEditing ? (
                      <input
                        className={tableInputClass}
                        value={draft.name}
                        onChange={e =>
                          setCreditPackageDrafts(state => ({
                            ...state,
                            [pack.id]: {...draft, name: e.target.value},
                          }))
                        }
                      />
                    ) : (
                      <span className="font-medium text-foreground">{pack.name}</span>
                    )}
                  </CreditPackageTableCell>
                </td>
                <td className="px-4 py-2">
                  <CreditPackageTableCell>
                    {isEditing ? (
                      <input
                        className={tableInputClass}
                        type="number"
                        min={0}
                        value={draft.credits}
                        onChange={e =>
                          setCreditPackageDrafts(state => ({
                            ...state,
                            [pack.id]: {...draft, credits: e.target.value},
                          }))
                        }
                      />
                    ) : (
                      <span>{pack.credits}</span>
                    )}
                  </CreditPackageTableCell>
                </td>
                <td className="px-4 py-2">
                  <CreditPackageTableCell>
                    {isEditing ? (
                      <input
                        className={tableInputClass}
                        type="number"
                        min={1}
                        value={draft.price}
                        onChange={e =>
                          setCreditPackageDrafts(state => ({
                            ...state,
                            [pack.id]: {...draft, price: e.target.value},
                          }))
                        }
                      />
                    ) : (
                      <span>{formatAed(pack.price)}</span>
                    )}
                  </CreditPackageTableCell>
                </td>
                <td className="px-4 py-2">
                  <CreditPackageTableCell className="h-auto min-h-9 flex-col items-start gap-1 py-1">
                    {isEditing ? (
                      assignableBenefits.length === 0 ? (
                        <span className="text-muted-foreground">No benefits</span>
                      ) : (
                        assignableBenefits.map(benefit => {
                          const checked = (draft.benefitIds ?? []).includes(benefit.id);
                          return (
                            <label
                              key={benefit.id}
                              className="flex items-center gap-1.5 text-foreground">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={e => {
                                  const next = e.target.checked
                                    ? [...(draft.benefitIds ?? []), benefit.id]
                                    : (draft.benefitIds ?? []).filter(id => id !== benefit.id);
                                  setCreditPackageDrafts(state => ({
                                    ...state,
                                    [pack.id]: {...draft, benefitIds: next},
                                  }));
                                }}
                              />
                              <span>{benefitLabel(benefit)}</span>
                            </label>
                          );
                        })
                      )
                    ) : (
                      <AssignedBenefitsList pack={pack} />
                    )}
                  </CreditPackageTableCell>
                </td>
                <td className="px-4 py-2">
                  <CreditPackageTableCell>
                    {isEditing ? (
                      <select
                        className={tableSelectClass}
                        value={draft.badge}
                        onChange={e =>
                          setCreditPackageDrafts(state => ({
                            ...state,
                            [pack.id]: {
                              ...draft,
                              badge: e.target.value as CreditPackageBadge | '',
                            },
                          }))
                        }>
                        <option value="">None</option>
                        <option value="popular">Popular</option>
                        <option value="value">Best Value</option>
                      </select>
                    ) : pack.badge ? (
                      <Badge tone={pack.badge === 'popular' ? 'coral' : 'sky'}>{pack.badge}</Badge>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </CreditPackageTableCell>
                </td>
                {showPurchaseLimit ? (
                  <td className="px-4 py-2">
                    <CreditPackageTableCell>
                      <PurchaseLimitCell
                        purchaseLimit={
                          isEditing
                            ? draft.purchaseLimit
                            : normalizeDraftPurchaseLimit(pack.purchaseLimit)
                        }
                        editing={isEditing}
                        onChange={
                          isEditing
                            ? next =>
                                setCreditPackageDrafts(state => ({
                                  ...state,
                                  [pack.id]: {...draft, purchaseLimit: next},
                                }))
                            : undefined
                        }
                      />
                    </CreditPackageTableCell>
                  </td>
                ) : null}
                {showMaxPurchases ? (
                  <td className="px-4 py-2">
                    <CreditPackageTableCell>
                      <MaxPurchasesCell
                        maxPurchases={
                          isEditing ? draft.maxPurchases : normalizeDraftMaxPurchases(pack.maxPurchases)
                        }
                        editing={isEditing}
                        onChange={
                          isEditing
                            ? next =>
                                setCreditPackageDrafts(state => ({
                                  ...state,
                                  [pack.id]: {...draft, maxPurchases: next},
                                }))
                            : undefined
                        }
                      />
                    </CreditPackageTableCell>
                  </td>
                ) : null}
                {showVat ? (
                  <td className="px-4 py-2">
                    <CreditPackageTableCell>
                      <span className="text-muted-foreground">{inclVat}</span>
                    </CreditPackageTableCell>
                  </td>
                ) : null}
                <td className="px-4 py-2">
                  <CreditPackageTableCell>
                    {pack.active ? (
                      <Badge tone="primary">Active</Badge>
                    ) : (
                      <Badge tone="muted">Inactive</Badge>
                    )}
                  </CreditPackageTableCell>
                </td>
                {canWrite ? (
                  <td className="px-4 py-2">
                    <CatalogActions
                      isEditing={isEditing}
                      saving={savingCreditPackage === pack.id}
                      active={pack.active}
                      toggling={togglingActiveId === `package:${pack.id}`}
                      onCancel={() => cancelEditCreditPackage(pack)}
                      onSave={() => void saveCreditPackage(pack.id)}
                      onEdit={() => startEditCreditPackage(pack)}
                      onToggleActive={() =>
                        setPendingToggle({
                          kind: 'package',
                          id: pack.id,
                          name: pack.name,
                          nextActive: !pack.active,
                        })
                      }
                    />
                  </td>
                ) : null}
              </tr>
            );
          })}
          {canWrite ? (
            <tr className="border-t-2 border-border bg-primary-soft/40">
              <td className="px-4 py-2">
                <CreditPackageTableCell>
                  <input
                    className={tableInputClass}
                    value={form.name}
                    onChange={e => setForm(current => ({...current, name: e.target.value}))}
                    placeholder={namePlaceholder}
                  />
                </CreditPackageTableCell>
              </td>
              <td className="px-4 py-2">
                <CreditPackageTableCell>
                  <input
                    className={tableInputClass}
                    type="number"
                    min={0}
                    value={form.credits}
                    onChange={e => setForm(current => ({...current, credits: e.target.value}))}
                    placeholder="0"
                  />
                </CreditPackageTableCell>
              </td>
              <td className="px-4 py-2">
                <CreditPackageTableCell>
                  <input
                    className={tableInputClass}
                    type="number"
                    min={1}
                    value={form.price}
                    onChange={e => setForm(current => ({...current, price: e.target.value}))}
                    placeholder={pricePlaceholder}
                  />
                </CreditPackageTableCell>
              </td>
              <td className="px-4 py-2">
                <CreditPackageTableCell className="h-auto min-h-9 flex-col items-start gap-1 py-1">
                  {assignableBenefits.length === 0 ? (
                    <span className="text-muted-foreground">No benefits</span>
                  ) : (
                    assignableBenefits.map(benefit => {
                      const checked = (form.benefitIds ?? []).includes(benefit.id);
                      return (
                        <label
                          key={benefit.id}
                          className="flex items-center gap-1.5 text-foreground">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={e => {
                              const next = e.target.checked
                                ? [...(form.benefitIds ?? []), benefit.id]
                                : (form.benefitIds ?? []).filter(id => id !== benefit.id);
                              setForm(current => ({...current, benefitIds: next}));
                            }}
                          />
                          <span>{benefitLabel(benefit)}</span>
                        </label>
                      );
                    })
                  )}
                </CreditPackageTableCell>
              </td>
              <td className="px-4 py-2">
                <CreditPackageTableCell>
                  <select
                    className={tableSelectClass}
                    value={form.badge}
                    onChange={e =>
                      setForm(current => ({
                        ...current,
                        badge: e.target.value as CreditPackageBadge | '',
                      }))
                    }>
                    <option value="">None</option>
                    <option value="popular">Popular</option>
                    <option value="value">Best Value</option>
                  </select>
                </CreditPackageTableCell>
              </td>
              {showPurchaseLimit ? (
                <td className="px-4 py-2">
                  <CreditPackageTableCell>
                    <PurchaseLimitCell
                      purchaseLimit={form.purchaseLimit}
                      editing
                      onChange={next => setForm(current => ({...current, purchaseLimit: next}))}
                    />
                  </CreditPackageTableCell>
                </td>
              ) : null}
              {showMaxPurchases ? (
                <td className="px-4 py-2">
                  <CreditPackageTableCell>
                    <MaxPurchasesCell
                      maxPurchases={form.maxPurchases}
                      editing
                      onChange={next => setForm(current => ({...current, maxPurchases: next}))}
                    />
                  </CreditPackageTableCell>
                </td>
              ) : null}
              {showVat ? (
                <td className="px-4 py-2">
                  <CreditPackageTableCell>
                    <span className="text-muted-foreground">
                      {Number.isFinite(Number(form.price)) && form.price
                        ? formatAed(Number(form.price) * (1 + vatRate))
                        : '-'}
                    </span>
                  </CreditPackageTableCell>
                </td>
              ) : null}
              <td className="px-4 py-2">
                <CreditPackageTableCell>
                  <span className="text-muted-foreground">-</span>
                </CreditPackageTableCell>
              </td>
              <td className="px-4 py-2">
                <CreditPackageTableCell className="flex-nowrap justify-end gap-1">
                  <span className={creditPackageActionButtonClass} aria-hidden />
                  <Button
                    size="sm"
                    className={creditPackageAddButtonClass}
                    disabled={
                      creatingCreditPackage ||
                      !form.name.trim() ||
                      form.credits.trim() === '' ||
                      !Number.isFinite(Number(form.credits)) ||
                      Number(form.credits) < 0 ||
                      !(Number(form.price) > 0)
                    }
                    onClick={() => void submitCreateCreditPackage(type)}>
                    {creatingCreditPackage ? (
                      <div className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current/40 border-t-current" />
                    ) : (
                      'Add'
                    )}
                  </Button>
                  <span className={creditPackageDeleteButtonClass} aria-hidden />
                </CreditPackageTableCell>
              </td>
            </tr>
          ) : null}
        </DataTable>
      </div>
    );
  };

  const saveCreditPackage = async (packId: number) => {
    const draft = creditPackageDrafts[packId];
    const creditsRaw = draft?.credits?.trim() ?? '';
    const credits = Number(creditsRaw);
    const price = Number(draft?.price);
    const name = draft?.name.trim() ?? '';
    if (!name) {
      setError('Credit package name cannot be empty.');
      return;
    }
    if (
      creditsRaw === '' ||
      !Number.isFinite(credits) ||
      credits < 0 ||
      !Number.isInteger(credits)
    ) {
      setError('Credits must be a whole number of 0 or more.');
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      setError('Enter a valid credit package price in AED.');
      return;
    }
    setSavingCreditPackage(packId);
    setError(null);
    try {
      await updateCreditPackage(packId, {
        name,
        credits,
        price,
        badge: draft.badge || null,
        purchaseLimit: normalizeDraftPurchaseLimit(draft.purchaseLimit),
        maxPurchases: parseMaxPurchasesInput(draft.maxPurchases ?? ''),
        benefitIds: draft.benefitIds ?? [],
      });
      setEditingCreditPackageId(current => (current === packId ? null : current));
      await loadPackages();
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Could not update credit package.');
    } finally {
      setSavingCreditPackage(null);
    }
  };

  const submitCreateCreditPackage = async (type: CreditPackageType) => {
    const form = type === 'membership' ? membershipPackageForm : oneTimePackageForm;
    const setForm = type === 'membership' ? setMembershipPackageForm : setOneTimePackageForm;
    setCreditPackageError(null);
    const creditsRaw = form.credits.trim();
    const credits = Number(creditsRaw);
    const price = Number(form.price);
    if (!form.name.trim()) {
      setCreditPackageError('Name is required.');
      return;
    }
    if (
      creditsRaw === '' ||
      !Number.isFinite(credits) ||
      credits < 0 ||
      !Number.isInteger(credits)
    ) {
      setCreditPackageError('Credits must be a whole number of 0 or more.');
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      setCreditPackageError('Price must be greater than zero.');
      return;
    }
    setCreatingCreditPackage(true);
    try {
      await createCreditPackage({
        name: form.name.trim(),
        type,
        credits,
        price,
        badge: form.badge || null,
        purchaseLimit: normalizeDraftPurchaseLimit(form.purchaseLimit),
        maxPurchases: parseMaxPurchasesInput(form.maxPurchases),
        benefitIds: form.benefitIds ?? [],
      });
      setForm({...emptyCreditPackageForm, type});
      await loadPackages();
    } catch (err) {
      setCreditPackageError(isApiError(err) ? err.message : 'Could not create credit package.');
    } finally {
      setCreatingCreditPackage(false);
    }
  };

  const startEditCreditPackage = (pack: CreditPackage) => {
    if (editingCreditPackageId && editingCreditPackageId !== pack.id) {
      const previous = packages.items.find(item => item.id === editingCreditPackageId);
      if (previous) {
        setCreditPackageDrafts(state => ({
          ...state,
          [previous.id]: {
            name: previous.name,
            type: previous.type ?? 'one_time',
            credits: String(previous.credits),
            price: String(previous.price),
            badge: previous.badge ?? '',
            purchaseLimit: normalizeDraftPurchaseLimit(previous.purchaseLimit),
            maxPurchases: normalizeDraftMaxPurchases(previous.maxPurchases),
            benefitIds: (previous.benefits ?? []).map(b => b.id),
          },
        }));
      }
    }
    setEditingCreditPackageId(pack.id);
    setCreditPackageDrafts(state => ({
      ...state,
      [pack.id]: {
        name: pack.name,
        type: pack.type ?? 'one_time',
        credits: String(pack.credits),
        price: String(pack.price),
        badge: pack.badge ?? '',
        purchaseLimit: normalizeDraftPurchaseLimit(pack.purchaseLimit),
        maxPurchases: normalizeDraftMaxPurchases(pack.maxPurchases),
        benefitIds: (pack.benefits ?? []).map(b => b.id),
      },
    }));
    setError(null);
  };

  const cancelEditCreditPackage = (pack: CreditPackage) => {
    setCreditPackageDrafts(state => ({
      ...state,
      [pack.id]: {
        name: pack.name,
        type: pack.type ?? 'one_time',
        credits: String(pack.credits),
        price: String(pack.price),
        badge: pack.badge ?? '',
        purchaseLimit: normalizeDraftPurchaseLimit(pack.purchaseLimit),
        maxPurchases: normalizeDraftMaxPurchases(pack.maxPurchases),
        benefitIds: (pack.benefits ?? []).map(b => b.id),
      },
    }));
    setEditingCreditPackageId(current => (current === pack.id ? null : current));
  };

  const setPackageActive = async (packId: number, nextActive: boolean) => {
    const key = `package:${packId}`;
    setTogglingActiveId(key);
    setError(null);
    try {
      await updateCreditPackage(packId, {active: nextActive});
      setPackages(state => ({
        ...state,
        items: state.items.map(item =>
          item.id === packId ? {...item, active: nextActive} : item,
        ),
      }));
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Could not update plan status.');
    } finally {
      setTogglingActiveId(null);
    }
  };

  const setPromoActive = async (promoId: number, nextActive: boolean) => {
    const key = `promo:${promoId}`;
    setTogglingActiveId(key);
    setError(null);
    try {
      await updatePromoCode(promoId, {active: nextActive});
      setPromos(state => ({
        ...state,
        items: state.items.map(item =>
          item.id === promoId ? {...item, active: nextActive} : item,
        ),
      }));
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Could not update promo status.');
    } finally {
      setTogglingActiveId(null);
    }
  };

  const confirmToggleActive = async () => {
    if (!pendingToggle) return;
    const target = pendingToggle;
    if (target.kind === 'package') {
      await setPackageActive(target.id, target.nextActive);
    } else {
      await setPromoActive(target.id, target.nextActive);
    }
    setPendingToggle(null);
  };

  const savePromo = async (promoId: number) => {
    const draft = promoDrafts[promoId];
    if (!draft) {
      return;
    }
    const parsed = parsePromoDraft(draft);
    if ('error' in parsed) {
      setError(parsed.error);
      return;
    }
    setSavingPromo(promoId);
    setError(null);
    try {
      await updatePromoCode(promoId, parsed);
      setEditingPromoId(current => (current === promoId ? null : current));
      await loadPromos();
    } catch (err) {
      setError(isApiError(err) ? err.message : 'Could not update promo code.');
    } finally {
      setSavingPromo(null);
    }
  };

  const startEditPromo = (promo: PromoCode) => {
    if (editingPromoId && editingPromoId !== promo.id) {
      const previous = promos.items.find(item => item.id === editingPromoId);
      if (previous) {
        setPromoDrafts(state => ({
          ...state,
          [previous.id]: promoDraftFromPromo(previous),
        }));
      }
    }
    setEditingPromoId(promo.id);
    setPromoDrafts(state => ({
      ...state,
      [promo.id]: promoDraftFromPromo(promo),
    }));
    setError(null);
  };

  const cancelEditPromo = (promo: PromoCode) => {
    setPromoDrafts(state => ({
      ...state,
      [promo.id]: promoDraftFromPromo(promo),
    }));
    setEditingPromoId(current => (current === promo.id ? null : current));
  };

  const submitCreatePromo = async () => {
    setPromoError(null);
    const parsed = parsePromoDraft(promoForm);
    if ('error' in parsed) {
      setPromoError(parsed.error);
      return;
    }
    setCreatingPromo(true);
    try {
      await createPromoCode(parsed);
      setPromoForm(emptyPromoForm);
      await loadPromos();
    } catch (err) {
      setPromoError(isApiError(err) ? err.message : 'Could not create promo code.');
    } finally {
      setCreatingPromo(false);
    }
  };

  if (loading && !overview && packages.items.length === 0 && promos.items.length === 0) {
    return <LoadingState label="Loading credits..." />;
  }

  return (
    <>
      <PageHeader
        title="Credit Plans"
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void loadPackages();
              void loadPromos();
              void loadMeta();
            }}>
            Refresh
          </Button>
        }
      />

      {error ? (
        <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-destructive">{error}</p>
      ) : null}

      {!canWrite ? (
        <p className="mb-4 rounded-xl bg-primary-soft px-4 py-3 text-sm text-primary-deep">
          View only - credit package prices and promo codes require super admin.
        </p>
      ) : null}

      <h2 className="mb-4 text-lg font-semibold text-foreground">Membership Plans</h2>
      {renderPackageCatalog(
        'membership',
        membershipPackages,
        membershipPackageForm,
        setMembershipPackageForm,
        'Founding Premium Pro',
        '109',
      )}

      <h2 className="mb-4 text-lg font-semibold text-foreground">Credit Plans</h2>
      {renderPackageCatalog(
        'one_time',
        oneTimePackages,
        oneTimePackageForm,
        setOneTimePackageForm,
        'Starter',
        '199',
      )}
      {creditPackageError ? <p className="mb-6 text-sm text-destructive">{creditPackageError}</p> : null}

      <CreditBenefitsPanel
        user={actor}
        onChange={() => {
          void loadBenefitCatalog();
        }}
      />

      <h2 className="mb-4 text-lg font-semibold text-foreground">Promo Codes</h2>
      <div className="mb-8">
        <DataTable
          columnHeaderClassNames={
            canWrite
              ? [undefined, undefined, undefined, undefined, 'text-right']
              : undefined
          }
          columns={
            canWrite
              ? ['Code', 'Type', 'Benefit', 'Status', 'Actions']
              : ['Code', 'Type', 'Benefit', 'Status']
          }>
          {promos.isLoading && promos.items.length === 0 ? (
            <tr>
              <td colSpan={canWrite ? 5 : 4} className="px-4 py-8 text-center">
                <div className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-border border-t-primary" />
              </td>
            </tr>
          ) : null}
          {promos.error ? (
            <tr>
              <td colSpan={canWrite ? 5 : 4} className="px-4 py-6 text-center">
                <p className="mb-2 text-sm text-destructive">{promos.error}</p>
                <button
                  className="text-xs text-primary underline"
                  onClick={() => void loadPromos()}>
                  Retry
                </button>
              </td>
            </tr>
          ) : null}
          {promos.items.map(promo => {
            const draft = promoDrafts[promo.id] ?? promoDraftFromPromo(promo);
            const isEditing = canWrite && editingPromoId === promo.id;
            const benefitInput = promoBenefitInputProps(draft.benefitType);

            return (
              <tr
                key={promo.id}
                className={cn(
                  'border-b border-border last:border-0',
                  !promo.active && 'bg-muted/30',
                  isEditing && 'bg-primary-soft/30',
                )}>
                <td className="px-4 py-2">
                  <CreditPackageTableCell>
                    {isEditing ? (
                      <input
                        className={cn(tableInputClass, 'font-mono uppercase')}
                        value={draft.code}
                        onChange={e =>
                          setPromoDrafts(state => ({
                            ...state,
                            [promo.id]: {...draft, code: e.target.value.toUpperCase()},
                          }))
                        }
                      />
                    ) : (
                      <span className="font-mono font-medium text-foreground">{promo.code}</span>
                    )}
                  </CreditPackageTableCell>
                </td>
                <td className="px-4 py-2">
                  <CreditPackageTableCell>
                    {isEditing ? (
                      <select
                        className={tableSelectClass}
                        value={draft.benefitType}
                        onChange={e =>
                          setPromoDrafts(state => ({
                            ...state,
                            [promo.id]: {
                              ...draft,
                              benefitType: e.target.value as PromoBenefitType,
                              benefitValue: '',
                            },
                          }))
                        }>
                        {PROMO_BENEFIT_OPTIONS.map(option => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-foreground">
                        {PROMO_BENEFIT_OPTIONS.find(item => item.value === promo.benefitType)?.label ??
                          promo.benefitType}
                      </span>
                    )}
                  </CreditPackageTableCell>
                </td>
                <td className="px-4 py-2">
                  <CreditPackageTableCell>
                    {isEditing ? (
                      <input
                        className={tableInputClass}
                        type="number"
                        min={benefitInput.min}
                        max={'max' in benefitInput ? benefitInput.max : undefined}
                        value={draft.benefitValue}
                        onChange={e =>
                          setPromoDrafts(state => ({
                            ...state,
                            [promo.id]: {...draft, benefitValue: e.target.value},
                          }))
                        }
                        placeholder={benefitInput.placeholder}
                      />
                    ) : (
                      <span className="text-foreground">{formatPromoBenefit(promo)}</span>
                    )}
                  </CreditPackageTableCell>
                </td>
                <td className="px-4 py-2">
                  <CreditPackageTableCell>
                    {promo.active ? (
                      <Badge tone="primary">Active</Badge>
                    ) : (
                      <Badge tone="muted">Inactive</Badge>
                    )}
                  </CreditPackageTableCell>
                </td>
                {canWrite ? (
                  <td className="px-4 py-2">
                    <CatalogActions
                      isEditing={isEditing}
                      saving={savingPromo === promo.id}
                      active={promo.active}
                      toggling={togglingActiveId === `promo:${promo.id}`}
                      onCancel={() => cancelEditPromo(promo)}
                      onSave={() => void savePromo(promo.id)}
                      onEdit={() => startEditPromo(promo)}
                      onToggleActive={() =>
                        setPendingToggle({
                          kind: 'promo',
                          id: promo.id,
                          name: promo.code,
                          nextActive: !promo.active,
                        })
                      }
                    />
                  </td>
                ) : null}
              </tr>
            );
          })}
          {canWrite ? (
            <tr className="border-t-2 border-border bg-primary-soft/40">
              <td className="px-4 py-2">
                <CreditPackageTableCell>
                  <input
                    className={cn(tableInputClass, 'font-mono uppercase')}
                    value={promoForm.code}
                    onChange={e =>
                      setPromoForm(form => ({...form, code: e.target.value.toUpperCase()}))
                    }
                    placeholder="HALA10"
                  />
                </CreditPackageTableCell>
              </td>
              <td className="px-4 py-2">
                <CreditPackageTableCell>
                  <select
                    className={tableSelectClass}
                    value={promoForm.benefitType}
                    onChange={e =>
                      setPromoForm(form => ({
                        ...form,
                        benefitType: e.target.value as PromoBenefitType | '',
                        benefitValue: '',
                      }))
                    }>
                    <option value="" disabled>
                      Please select
                    </option>
                    {PROMO_BENEFIT_OPTIONS.map(option => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </CreditPackageTableCell>
              </td>
              <td className="px-4 py-2">
                <CreditPackageTableCell>
                  <input
                    className={tableInputClass}
                    type="number"
                    min={promoBenefitInputProps(promoForm.benefitType).min}
                    max={
                      'max' in promoBenefitInputProps(promoForm.benefitType)
                        ? promoBenefitInputProps(promoForm.benefitType).max
                        : undefined
                    }
                    value={promoForm.benefitValue}
                    onChange={e =>
                      setPromoForm(form => ({...form, benefitValue: e.target.value}))
                    }
                    placeholder={promoBenefitInputProps(promoForm.benefitType).placeholder}
                  />
                </CreditPackageTableCell>
              </td>
              <td className="px-4 py-2">
                <CreditPackageTableCell>
                  <Badge tone="sky">New</Badge>
                </CreditPackageTableCell>
              </td>
              <td className="px-4 py-2">
                <CreditPackageTableCell className="flex-nowrap justify-end gap-1">
                  <span className={creditPackageActionButtonClass} aria-hidden />
                  <Button
                    size="sm"
                    className={creditPackageAddButtonClass}
                    disabled={creatingPromo || !isPromoDraftValid(promoForm)}
                    onClick={() => void submitCreatePromo()}>
                    {creatingPromo ? (
                      <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current/40 border-t-current" />
                    ) : (
                      'Add'
                    )}
                  </Button>
                  <span className={creditPackageDeleteButtonClass} aria-hidden />
                </CreditPackageTableCell>
              </td>
            </tr>
          ) : null}
        </DataTable>
        {promoError ? <p className="mt-2 text-sm text-destructive">{promoError}</p> : null}
      </div>

      <ConfirmDialog
        open={pendingToggle !== null}
        title={pendingToggle?.nextActive ? 'Enable this?' : 'Disable this?'}
        body={
          pendingToggle
            ? pendingToggle.nextActive
              ? `"${pendingToggle.name}" will be available for purchase again.`
              : `"${pendingToggle.name}" will be hidden from purchase until you enable it again.`
            : ''
        }
        confirmLabel={
          togglingActiveId
            ? pendingToggle?.nextActive
              ? 'Enabling...'
              : 'Disabling...'
            : pendingToggle?.nextActive
              ? 'Enable'
              : 'Disable'
        }
        destructive={!pendingToggle?.nextActive}
        onClose={() => {
          if (!togglingActiveId) setPendingToggle(null);
        }}
        onConfirm={() => void confirmToggleActive()}
      />
    </>
  );
}
