import {request, requestBlob, requestFormData} from './client';
import {buildListQuery, DEFAULT_PER_PAGE} from '@/lib/pagination';
import type {
  ActivityLogEntry,
  AdminInvitePreview,
  AdminNotificationPrefs,
  AdminProfileResponse,
  AdminUser,
  AdminUserDetail,
  CatalogService,
  Client,
  ClientSummary,
  CreateServiceInput,
  CreditsOverview,
  HealthResponse,
  InviteAdminInput,
  InviteAdminResult,
  LeadDetail,
  LeadSummary,
  ListActivityLogsParams,
  Paginated,
  Professional,
  ProfessionalAdminNote,
  ProfessionalSummary,
  ProfessionalTxn,
  RejectVerificationInput,
  SessionResponse,
  SessionUser,
  UpdateAdminInput,
  UpdateClientInput,
  UpdateLeadInput,
  UpdateProfessionalInput,
  UpsertProfessionalNoteInput,
  UpdateServiceInput,
  VerificationQueueItem,
  VerificationQueueResponse,
  VerificationDocTypeMeta,
  AdjustCreditsInput,
  SupportTicketDetail,
  SupportTicketSummary,
  UpdateSupportTicketInput,
  ConversationDetail,
  ConversationSummary,
  DashboardOverview,
  NavBadges,
  AdminNotification,
  AdminNotificationsResponse,
  OnlinePlanDetail,
  OnlinePlanRevision,
  OnlinePlanSummary,
} from './types';

export type {
  AdminNotificationPrefs,
  AdminProfileResponse,
  ActivityLogEntry,
  ActivityLogEntityRef,
  AdminPermission,
  AdminPermissionCatalogItem,
  AdminRole,
  AdminRoleRecord,
  AdminRolesResponse,
  AdminUser,
  AdminUserDetail,

  AdjustCreditsInput,
  ListActivityLogsParams,
  CatalogService,
  Client,
  ClientConsents,
  ClientSummary,
  ChatMessage,
  ConversationDetail,
  ConversationSummary,
  CreateCreditPlanInput,
  CreateCreditPackageInput,
  CreatePromoInput,
  CreateServiceInput,
  CmsContent,
  CmsContentStatus,
  CmsResourceGuideContent,
  CmsResourceGuideLocale,
  DashboardActivity,
  DashboardActivityKind,
  DashboardCounts,
  DashboardOverview,
  NavBadges,
  AdminNotification,
  AdminNotificationsResponse,
  CreditLedgerEntry,
  CreditPlan,
  CreditPlanBadge,
  CreditPackage,
  CreditPackageBadge,
  CreditsOverview,
  CreditPurchase,
  HealthResponse,
  InviteAdminInput,
  LeadDetail,
  LeadLifecycleStatus,
  LeadNotifiedProfessional,
  LeadStatus,
  LeadSummary,
  LeadUnlock,
  MessageAuthor,
  NotificationPrefs,
  OnlinePlanDetail,
  OnlinePlanRevision,
  OnlinePlanSummary,
  Paginated,
  PaginationMeta,
  Professional,
  ProfessionalAdminNote,
  ProfessionalSummary,
  ProfessionalTxn,
  UpsertProfessionalNoteInput,
  ProPricing,
  ProServiceRate,
  MatchPrefs,
  PersonalProfile,
  ProfileCompletionPayload,
  PromoCode,
  RejectVerificationInput,
  SessionResponse,
  SessionUser,
  SupportTicketDetail,
  SupportTicketStatus,
  SupportTicketSummary,
  SupportUserType,
  UpdateAdminInput,
  UpdateClientInput,
  UpdateCreditPlanInput,
  UpdateCreditPackageInput,
  UpdateLeadInput,
  UpdateProfessionalInput,
  UpdatePromoInput,
  UpdateServiceInput,
  UpdateSupportTicketInput,
  VerificationStatus,
  VerificationQueueItem,
  VerificationQueueResponse,
  VerificationDocTypeMeta,
  VerificationFile,
} from './types';
export {ApiError, isApiError} from './errors';

export function getHealth() {
  return request<HealthResponse>('/v1/health');
}

export function getDashboardOverview() {
  return request<DashboardOverview>('/v1/dashboard');
}

export function getNavBadges() {
  return request<NavBadges>('/v1/nav-badges');
}

export function listAdminNotifications() {
  return request<AdminNotificationsResponse>('/v1/notifications');
}

export function markAdminNotificationRead(id: number | 'all') {
  return request<AdminNotificationsResponse & {notification?: AdminNotification}>(
    `/v1/notifications/${id}`,
    {
      method: 'PATCH',
      body: JSON.stringify(id === 'all' ? {all: true} : {}),
    },
  );
}

export function login(email: string, password: string) {
  return request<SessionResponse>('/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({email, password}),
  });
}

export function forgotPassword(email: string) {
  return request<{ok: boolean; message: string}>('/v1/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({email: email.trim().toLowerCase()}),
  });
}

export function resendForgotPassword(email: string) {
  return request<{ok: boolean; message: string}>('/v1/auth/forgot-password/resend', {
    method: 'POST',
    body: JSON.stringify({email: email.trim().toLowerCase()}),
  });
}

export function resetPassword(input: {
  email: string;
  code: string;
  password: string;
  passwordConfirmation: string;
}) {
  return request<SessionResponse & {ok: boolean; message: string}>('/v1/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({
      email: input.email.trim().toLowerCase(),
      code: input.code.trim(),
      password: input.password,
      passwordConfirmation: input.passwordConfirmation,
    }),
  });
}

export function listAdmins() {
  return request<AdminUser[]>('/v1/admins');
}

export function getAdmin(id: number | string) {
  return request<AdminUserDetail>(`/v1/admins/${id}`);
}

export function inviteAdmin(input: InviteAdminInput) {
  return request<InviteAdminResult>('/v1/admins', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function resendAdminInvite(id: number) {
  return request<{ok: boolean; emailSent: boolean; admin: AdminUser}>(
    `/v1/admins/${id}/resend-invite`,
    {method: 'POST'},
  );
}

export function previewAdminInvite(token: string) {
  return request<AdminInvitePreview>(`/v1/auth/invite/${encodeURIComponent(token)}`);
}

export function acceptAdminInvite(
  token: string,
  input: {name: string; password: string; passwordConfirmation: string},
) {
  return request<SessionResponse & {ok: boolean; message: string}>(
    `/v1/auth/invite/${encodeURIComponent(token)}`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
}

export function updateAdmin(id: number, input: UpdateAdminInput & {actorId: number}) {
  return request<AdminUserDetail>(`/v1/admins/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function deleteAdmin(id: number) {
  return request<{ok: boolean}>(`/v1/admins/${id}`, {method: 'DELETE'});
}

export async function getCreditsOverview(
  params: {page?: number; perPage?: number} = {},
): Promise<CreditsOverview> {
  const {listCreditPlans, listPromoCodes} = await import('@/lib/apis');
  const [packs, promos, rest] = await Promise.all([
    listCreditPlans(),
    listPromoCodes(),
    request<Omit<CreditsOverview, 'packs' | 'promos'>>(
      `/v1/credits-meta${buildListQuery(params)}`,
    ),
  ]);
  return {...rest, packs, promos};
}

export {createPromoCode, listPromoCodes, updatePromoCode} from '@/lib/apis';
export {createService, listServices, reorderServices, updateService} from '@/lib/apis';
export {
  archiveCmsContent,
  createCmsContent,
  getCmsContent,
  listCmsContents,
  updateCmsContent,
} from '@/lib/apis';

export function adjustCredits(input: AdjustCreditsInput) {
  return request<Professional>(`/v1/credit-adjustments`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export type ProfessionalSortBy =
  | 'id'
  | 'name'
  | 'email'
  | 'phone'
  | 'services'
  | 'location'
  | 'joined'
  | 'verification'
  | 'status'
  | 'credits'
  | 'profile';

export type ListProfessionalsParams = {
  page?: number;
  perPage?: number;
  q?: string;
  /** @deprecated Prefer accountStatuses */
  filter?: string;
  id?: string | number;
  /** Explicit IDs for selected-row export (takes precedence over other filters). */
  ids?: Array<string | number>;
  name?: string;
  email?: string;
  phone?: string;
  /** Multi-select catalog service ids (OR). */
  serviceIds?: Array<string | number>;
  location?: string;
  createdFrom?: string;
  createdTo?: string;
  /** Multi-select verification statuses (OR). */
  verificationStatuses?: string[];
  /** Multi-select account statuses (OR): active|suspended|deleted */
  accountStatuses?: string[];
  creditsMin?: string | number;
  creditsMax?: string | number;
  profileMin?: string | number;
  profileMax?: string | number;
  sortBy?: ProfessionalSortBy;
  sortDir?: 'asc' | 'desc';};

export function listProfessionals(params: ListProfessionalsParams = {}) {
  return request<Paginated<ProfessionalSummary>>(`/v1/professionals${buildListQuery(params)}`);
}

/** Download filtered professionals as CSV (same filters/sort as the list). */
export function exportProfessionalsCsv(
  params: Omit<ListProfessionalsParams, 'page' | 'perPage'> = {},
) {
  return requestBlob(`/v1/professionals/export${buildListQuery(params)}`);
}

export type ProfessionalBulkAction = 'suspend' | 'unsuspend';

export type ProfessionalBulkResult = {
  action: ProfessionalBulkAction;
  updated: number;
  failed: Array<{id: string; message: string}>;
  updatedIds: string[];
};

export function bulkUpdateProfessionals(
  ids: Array<string | number>,
  action: ProfessionalBulkAction,
) {
  return request<ProfessionalBulkResult>('/v1/professionals/bulk', {
    method: 'POST',
    body: JSON.stringify({ids: ids.map(String), action}),
  });
}

export function getProfessional(id: string) {
  return request<Professional>(`/v1/professionals/${id}`);
}

export type WalletTxnSortBy =
  | 'id'
  | 'source'
  | 'type'
  | 'credits'
  | 'paid'
  | 'reference'
  | 'payment'
  | 'date';

export type ListProfessionalWalletParams = {
  page?: number;
  perPage?: number;
  /** Exact transaction id. */
  id?: string | number;
  /** Comma-separated or array: purchase|spend|adjustment|membership_grant|expiry */
  type?: string | string[];
  /** Comma-separated or array: completed|test|none */
  payment?: string | string[];
  createdFrom?: string;
  createdTo?: string;
  /** Source / pack / label search. */
  q?: string;
  reference?: string;
  creditsMin?: string | number;
  creditsMax?: string | number;
  paidMin?: string | number;
  paidMax?: string | number;
  sortBy?: WalletTxnSortBy;
  sortDir?: 'asc' | 'desc';};

export function listProfessionalWalletTransactions(
  id: string,
  params: ListProfessionalWalletParams = {},
) {
  return request<Paginated<ProfessionalTxn>>(
    `/v1/professionals/${id}/wallet-transactions${buildListQuery(params)}`,
  );
}

export function updateProfessional(id: string, input: UpdateProfessionalInput) {
  return request<Professional>(`/v1/professionals/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function createProfessionalNote(
  professionalId: string,
  input: UpsertProfessionalNoteInput,
) {
  return request<ProfessionalAdminNote>(`/v1/professionals/${professionalId}/notes`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateProfessionalNote(
  professionalId: string,
  noteId: string,
  input: UpsertProfessionalNoteInput,
) {
  return request<ProfessionalAdminNote>(
    `/v1/professionals/${professionalId}/notes/${noteId}`,
    {
      method: 'PATCH',
      body: JSON.stringify(input),
    },
  );
}

export function deleteProfessionalNote(professionalId: string, noteId: string) {
  return request<void>(`/v1/professionals/${professionalId}/notes/${noteId}`, {
    method: 'DELETE',
  });
}

export async function listVerificationQueue(
  params: {page?: number; perPage?: number; status?: string; q?: string} = {},
): Promise<
  VerificationQueueResponse & {
    meta: Paginated<VerificationQueueItem>['meta'];
    counts: Record<string, number>;
  }
> {
  const data = await request<
    | (VerificationQueueResponse & {
        data?: VerificationQueueItem[];
        meta?: Paginated<VerificationQueueItem>['meta'];
        counts?: Record<string, number>;
      })
    | VerificationQueueItem[]
  >(`/v1/verification${buildListQuery(params)}`);
  if (Array.isArray(data)) {
    return {
      documentTypes: [],
      items: data,
      meta: {
        page: 1,
        perPage: data.length || DEFAULT_PER_PAGE,
        total: data.length,
        lastPage: 1,
      },
      counts: {
        all: data.length,
        pending: 0,
        rejected: 0,
        verified: 0,
        expiring_soon: 0,
        expired: 0,
      },
    };
  }
  const items = data.data ?? data.items ?? [];
  return {
    documentTypes: data.documentTypes ?? [],
    items,
    meta: data.meta ?? {
      page: 1,
      perPage: items.length || DEFAULT_PER_PAGE,
      total: items.length,
      lastPage: 1,
    },
    counts: data.counts ?? {all: items.length, pending: 0, rejected: 0, verified: 0},
  };
}

export function approveVerification(id: string) {
  return request<Professional>(`/v1/verification/${id}/approve`, {method: 'POST'});
}

export function rejectVerification(id: string, input: RejectVerificationInput = {}) {
  return request<Professional>(`/v1/verification/${id}/reject`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function approveVerificationFile(professionalId: string, fileId: string) {
  return request<Professional>(
    `/v1/verification/${encodeURIComponent(professionalId)}/files/${encodeURIComponent(fileId)}/approve`,
    {method: 'POST'},
  );
}

export function rejectVerificationFile(
  professionalId: string,
  fileId: string,
  input: RejectVerificationInput = {},
) {
  return request<Professional>(
    `/v1/verification/${encodeURIComponent(professionalId)}/files/${encodeURIComponent(fileId)}/reject`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
}

export function markVerificationFileUnderReview(professionalId: string, fileId: string) {
  return request<Professional>(
    `/v1/verification/${encodeURIComponent(professionalId)}/files/${encodeURIComponent(fileId)}/under-review`,
    {method: 'POST'},
  );
}

export async function fetchVerificationFileBlob(professionalId: string, fileId: string) {
  return requestBlob(
    `/v1/verification/${encodeURIComponent(professionalId)}/files/${encodeURIComponent(fileId)}`,
  );
}

export async function openVerificationFile(professionalId: string, fileId: string) {
  const blob = await fetchVerificationFileBlob(professionalId, fileId);
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener,noreferrer');
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function listClients(
  params: {page?: number; perPage?: number; q?: string; filter?: string} = {},
) {
  return request<Paginated<ClientSummary>>(`/v1/clients${buildListQuery(params)}`);
}

export function getClient(id: string) {
  return request<Client>(`/v1/clients/${id}`);
}

export function updateClient(id: string, input: UpdateClientInput) {
  return request<Client>(`/v1/clients/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export type LeadSortBy =
  | 'id'
  | 'goal'
  | 'goalDetail'
  | 'format'
  | 'frequency'
  | 'days'
  | 'times'
  | 'location'
  | 'radius'
  | 'client'
  | 'coach'
  | 'source'
  | 'unlocks'
  | 'status'
  | 'posted';

export type ListLeadsParams = {
  page?: number;
  perPage?: number;
  /** Single status (legacy) or use statuses. */
  status?: string | string[];
  statuses?: string | string[];
  id?: string | number;
  serviceIds?: string | string[];
  goalDetail?: string;
  formats?: string | string[];
  frequencies?: string | string[];
  days?: string | string[];
  times?: string | string[];
  location?: string;
  radiusMin?: string | number;
  radiusMax?: string | number;
  client?: string;
  coach?: string;
  sources?: string | string[];
  unlocksMin?: string | number;
  unlocksMax?: string | number;
  createdFrom?: string;
  createdTo?: string;
  clientId?: string | number;
  assignedCoachId?: string | number;
  sortBy?: LeadSortBy;
  sortDir?: 'asc' | 'desc';
};

export function listLeads(params: ListLeadsParams = {}) {
  return request<Paginated<LeadSummary>>(`/v1/leads${buildListQuery(params)}`);
}

export function getLead(id: number) {
  return request<LeadDetail>(`/v1/leads/${id}`);
}

export function updateLead(id: number, input: UpdateLeadInput) {
  return request<LeadDetail>(`/v1/leads/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function listSupportTickets(
  params: {page?: number; perPage?: number; status?: string; q?: string} = {},
) {
  return request<Paginated<SupportTicketSummary>>(`/v1/support${buildListQuery(params)}`);
}

export function getSupportTicket(id: number) {
  return request<SupportTicketDetail>(`/v1/support/${id}`);
}

export function updateSupportTicket(id: number, input: UpdateSupportTicketInput) {
  return request<SupportTicketDetail>(`/v1/support/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export type SupportContactSettings = {
  supportEmail: string;
  supportPhone: string;
};

export type BillingSettings = {
  vatRate: number;
  vatPercent: number;
};

export function getSupportContactSettings() {
  return request<SupportContactSettings>('/v1/platform-settings/support-contact');
}

export function updateSupportContactSettings(input: SupportContactSettings) {
  return request<SupportContactSettings>('/v1/platform-settings/support-contact', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function getBillingSettings() {
  return request<BillingSettings>('/v1/platform-settings/billing');
}

export function updateBillingSettings(input: {vatPercent: number}) {
  return request<BillingSettings>('/v1/platform-settings/billing', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export type LeadsSettings = {
  maxUnlocks: number;
  showOpenLeadsOnlyToNotified: boolean;
};

export function getLeadsSettings() {
  return request<LeadsSettings>('/v1/platform-settings/leads');
}

export function updateLeadsSettings(input: {
  maxUnlocks?: number;
  showOpenLeadsOnlyToNotified?: boolean;
}) {
  return request<LeadsSettings>('/v1/platform-settings/leads', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export type FeaturesSettings = {
  onlinePlansEnabled: boolean;
};

export function getFeaturesSettings() {
  return request<FeaturesSettings>('/v1/platform-settings/features');
}

export function updateFeaturesSettings(input: Partial<FeaturesSettings>) {
  return request<FeaturesSettings>('/v1/platform-settings/features', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export type ErrorLogRetentionSettings = {
  retentionDays: number;
  cleanupCycleHours: number;
  lastCleanupAt: string | null;
};

export function getErrorLogRetentionSettings() {
  return request<ErrorLogRetentionSettings>('/v1/platform-settings/error-logs');
}

export function updateErrorLogRetentionSettings(input: {
  retentionDays: number;
  cleanupCycleHours: number;
}) {
  return request<ErrorLogRetentionSettings>('/v1/platform-settings/error-logs', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export type MobilePlatformPolicy = {
  latestVersion: string;
  forceUpdate: boolean;
  storeUrl: string;
};

export type MobileAppPolicySettings = {
  android: MobilePlatformPolicy;
  ios: MobilePlatformPolicy;
};

export function getMobileAppSettings() {
  return request<MobileAppPolicySettings>('/v1/platform-settings/mobile-app');
}

export function updateMobileAppSettings(
  input: Partial<{
    android: Partial<MobilePlatformPolicy>;
    ios: Partial<MobilePlatformPolicy>;
  }>,
) {
  return request<MobileAppPolicySettings>('/v1/platform-settings/mobile-app', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export type AppPromoFrequency = 'every_open' | 'once';

export type AppPromoSlide = {
  id: string;
  imageUrl: string;
  sortOrder: number;
};

export type AppPromoSettings = {
  enabled: boolean;
  frequency: AppPromoFrequency;
  version: number;
  slideCount: number;
  slides: AppPromoSlide[];
};

export function getAppPromoSettings() {
  return request<AppPromoSettings>('/v1/platform-settings/app-promo');
}

export function updateAppPromoSettings(input: {
  enabled?: boolean;
  frequency?: AppPromoFrequency;
}) {
  return request<AppPromoSettings>('/v1/platform-settings/app-promo', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function uploadAppPromoSlide(file: File) {
  const form = new FormData();
  form.append('file', file);
  return requestFormData<AppPromoSettings>(
    '/v1/platform-settings/app-promo/slides',
    form,
  );
}

export function deleteAppPromoSlide(id: string) {
  return request<AppPromoSettings>(`/v1/platform-settings/app-promo/slides/${id}`, {
    method: 'DELETE',
  });
}

export function reorderAppPromoSlides(orderedIds: string[]) {
  return request<AppPromoSettings>('/v1/platform-settings/app-promo/slides/reorder', {
    method: 'PATCH',
    body: JSON.stringify({orderedIds}),
  });
}

/** Public image URL for admin thumbnails (no auth header needed on <img>). */
export function appPromoSlidePublicImageUrl(slideId: string) {
  const adminBase = (typeof process !== 'undefined'
    ? process.env.NEXT_PUBLIC_API_BASE_URL
    : '')?.replace(/\/$/, '') ?? '';
  const publicBase = adminBase.replace(/\/admin$/, '');
  return `${publicBase}/v1/platform-settings/app-promo/slides/${slideId}/image`;
}

export type NotifyChannel = 'inApp' | 'push' | 'email' | 'sms' | 'whatsapp';

export type NotifyFrequencyField =
  | 'maxPerStretch'
  | 'intervalHours'
  | 'batchSize'
  | 'batchDurationHours'
  | 'maxBatches'
  | 'daysBefore';

export type NotificationPolicyEvent = {
  key: string;
  title: string;
  description: string;
  group: string;
  required: boolean;
  channels: Record<NotifyChannel, boolean>;
  availableChannels: NotifyChannel[];
  frequency: Partial<Record<NotifyFrequencyField, number>> | null;
  availableFrequency: NotifyFrequencyField[];
};

export type NotificationPolicySettings = {
  required: NotificationPolicyEvent[];
  optional: NotificationPolicyEvent[];
};

export type NotificationPolicyPatch = {
  events?: Record<
    string,
    {
      channels?: Partial<Record<NotifyChannel, boolean>>;
      frequency?: Partial<Record<NotifyFrequencyField, number>>;
    }
  >;
};

export function getNotificationPolicySettings() {
  return request<NotificationPolicySettings>('/v1/platform-settings/notifications');
}

export function updateNotificationPolicySettings(input: NotificationPolicyPatch) {
  return request<NotificationPolicySettings>('/v1/platform-settings/notifications', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export type SmsProviderId = 'brevo' | 'messagecentral' | 'twilio';

export type SmsProviderSettings = {
  provider: SmsProviderId;
  providers: SmsProviderId[];
};

export function getSmsProviderSettings() {
  return request<SmsProviderSettings>('/v1/platform-settings/sms-provider');
}

export function updateSmsProviderSettings(input: {provider: SmsProviderId}) {
  return request<SmsProviderSettings>('/v1/platform-settings/sms-provider', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export type LeadPricingMode = 'match_scaled' | 'factor_based';

export type LeadCreditLimits = {
  minCredits: number | null;
  maxCredits: number | null;
};

export type LeadPricingConfig = {
  mode: LeadPricingMode;
  matchScaled: {fullMatchCredits: number} & LeadCreditLimits;
  factorBased: {
    services: Record<string, number>;
    formats: Record<string, number>;
    startTraining: Record<string, number>;
    frequency: Record<string, number>;
  } & LeadCreditLimits;
};

export type LeadPricingPayload = {
  config: LeadPricingConfig;
  services: Array<{
    id: string;
    name: string;
    nameAr: string | null;
    active: boolean;
    credits: number;
  }>;
  meta: {
    formatLeaves: Array<{id: string; credits: number}>;
    startTrainingOptions: Array<{id: string; credits: number}>;
    frequencyOptions: Array<{id: string; credits: number}>;
  };
};

export type LeadPricingPatch = {
  mode?: LeadPricingMode;
  matchScaled?: {
    fullMatchCredits?: number;
    minCredits?: number | null;
    maxCredits?: number | null;
  };
  factorBased?: {
    services?: Record<string, number>;
    formats?: Record<string, number>;
    startTraining?: Record<string, number>;
    frequency?: Record<string, number>;
    minCredits?: number | null;
    maxCredits?: number | null;
  };
};

export function getLeadPricing() {
  return request<LeadPricingPayload>('/v1/lead-pricing');
}

export function updateLeadPricing(input: LeadPricingPatch) {
  return request<LeadPricingPayload>('/v1/lead-pricing', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function listConversations(params: {page?: number; perPage?: number} = {}) {
  return request<Paginated<ConversationSummary>>(`/v1/messages${buildListQuery(params)}`);
}

export function getConversation(id: string) {
  return request<ConversationDetail>(`/v1/messages/${id}`);
}

export function listOnlinePlans(params: {page?: number; perPage?: number} = {}) {
  return request<Paginated<OnlinePlanSummary>>(`/v1/online-plans${buildListQuery(params)}`);
}

export function getOnlinePlan(id: number) {
  return request<OnlinePlanDetail>(`/v1/online-plans/${id}`);
}

export function listActivityLogs(params: ListActivityLogsParams = {}) {
  return request<Paginated<ActivityLogEntry>>(
    `/v1/activity-logs${buildListQuery(params)}`,
  );
}

export function listClientActivityLogs(
  id: string | number,
  params: ListActivityLogsParams = {},
) {
  return request<Paginated<ActivityLogEntry>>(
    `/v1/clients/${id}/activity-logs${buildListQuery(params)}`,
  );
}

export function listProfessionalActivityLogs(
  id: string | number,
  params: ListActivityLogsParams = {},
) {
  return request<Paginated<ActivityLogEntry>>(
    `/v1/professionals/${id}/activity-logs${buildListQuery(params)}`,
  );
}

export function listLeadActivityLogs(
  id: string | number,
  params: ListActivityLogsParams = {},
) {
  return request<Paginated<ActivityLogEntry>>(
    `/v1/leads/${id}/activity-logs${buildListQuery(params)}`,
  );
}

export function getAdminProfile() {
  return request<AdminProfileResponse>('/v1/me');
}

export function updateAdminProfile(body: {name?: string; email?: string}) {
  return request<{
    user: SessionUser;
    notificationPrefs: AdminNotificationPrefs;
    verificationRequired?: {email: string; resendAvailableAt: string};
  }>('/v1/me', {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

export function verifyAdminEmailChange(body: {email: string; code: string}) {
  return request<{user: SessionUser; notificationPrefs: AdminNotificationPrefs}>(
    '/v1/me/email/verify',
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
  );
}

export function resendAdminEmailChange(body: {email: string}) {
  return request<{email: string; resendAvailableAt: string}>('/v1/me/email/resend', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function changeAdminPassword(body: {
  currentPassword: string;
  password: string;
  passwordConfirmation: string;
}) {
  return request<{ok: boolean; message: string}>('/v1/me/password', {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

export function updateAdminNotificationPrefs(body: Partial<AdminNotificationPrefs>) {
  return request<{notificationPrefs: AdminNotificationPrefs}>('/v1/me/notifications', {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

export type ErrorLogEntry = {
  id: number;
  level: 'error' | 'warn';
  source: string;
  statusCode: number | null;
  method: string | null;
  path: string | null;
  userType: string | null;
  userId: number | null;
  message: string;
  stack?: string | null;
  context?: Record<string, unknown>;
  resolvedAt: string | null;
  resolvedByAdminId: number | null;
  createdAt: string | null;
};

export type ListErrorLogsParams = {
  page?: number;
  perPage?: number;
  source?: string;
  level?: string;
  state?: 'unresolved' | 'resolved' | 'all';
  q?: string;
};

export function listErrorLogs(params: ListErrorLogsParams = {}) {
  return request<Paginated<ErrorLogEntry>>(`/v1/error-logs${buildListQuery(params)}`);
}

export function resolveErrorLog(id: number, resolved: boolean) {
  return request<ErrorLogEntry>(`/v1/error-logs/${id}/resolve`, {
    method: 'PATCH',
    body: JSON.stringify({resolved}),
  });
}
