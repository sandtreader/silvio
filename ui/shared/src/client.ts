// Typed HTTP client over global fetch for the Silvio REST API, shared by the
// member and admin UIs. Same-origin cookie sessions (credentials: 'include');
// tenancy follows the server (decision #2): hostname mode by default, with
// the /api/v1/g/{slug} path prefix as the host-independent fallback. Every
// failure — HTTP, network, malformed body — surfaces as ApiError, never
// anything else.

import type {
  BrandSlot,
  DemurrageBand,
  EmailTemplateKind,
  ListingBadge,
  MemberRole,
  MemberStatus,
  OperatorGroupPatch,
  PaymentRequestInput,
  SearchDomain,
} from './types.js';
import { buildPath } from './routes.js';
import type {
  CallArgs,
  JsonBody,
  JsonResponse,
  Method,
  MethodsOf,
  OperatorPath,
  OperatorRoute,
  Query,
  RawOptions,
  TenantPath,
  TenantRoute,
} from './routes.js';

/** The server's {error: {code, message}} shape, plus the HTTP status. */
export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

export interface ApiClientOptions {
  /** Origin prefix, e.g. 'http://localhost:1862'. Default '' (same origin). */
  baseUrl?: string;
  /** Group slug for /g/{slug} path mode; omit for hostname (custom domain) mode. */
  group?: string;
}

export type TxAction = 'accept' | 'decline' | 'cancel';
export type MemberAction = 'approve' | 'suspend' | 'reinstate' | 'remove';

// Request inputs are the server's request schemas (#29), named for callers.

export type PayInput = JsonBody<'/api/v1/payments', 'post'>;
export type InvoiceInput = JsonBody<'/api/v1/invoices', 'post'>;
export type ListingInput = JsonBody<'/api/v1/listings', 'post'>;
export type ApplicationInput = JsonBody<'/api/v1/applications', 'post'>;

/** POST /me/tokens body (decision #9). Amount caps are integer minor units;
 * maxPeriodAmount and periodDays must be given together; trade:autonomous
 * requires maxTxAmount (the server enforces both). */
export type CreateTokenInput = JsonBody<'/api/v1/me/tokens', 'post'>;

export type PolicyInput = JsonBody<'/api/v1/admin/policies', 'post'>;
export type TransactionFilter = Query<'/api/v1/admin/transactions', 'get'>;
export type AuditFilter = Query<'/api/v1/admin/audit', 'get'>;
/** Body is markdown source (decision #13). */
export type PageInput = JsonBody<'/api/v1/admin/pages', 'post'>;
/** Body is markdown source (decision #13); publishedAt defaults to now. */
export type NewsInput = JsonBody<'/api/v1/admin/news', 'post'>;
export type CreateGroupInput = JsonBody<'/api/v1/operator/groups', 'post'>;

export class ApiClient {
  private readonly baseUrl: string;
  private readonly group: string | undefined;

  constructor(options: ApiClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? '').replace(/\/+$/, '');
    this.group = options.group;
  }

  /** Group-scoped API prefix: hostname mode or the /g/{slug} fallback. */
  groupPath(): string {
    return this.group === undefined ? '/api/v1' : `/api/v1/g/${this.group}`;
  }

  // Every call names its route by OpenAPI key (#29), so method, params,
  // query, body and result are checked against api-types.ts.

  private tenant<R extends TenantRoute, M extends MethodsOf<TenantPath<R>>>(
    method: M,
    route: R,
    ...[options]: CallArgs<TenantPath<R>, M>
  ): Promise<JsonResponse<TenantPath<R>, M>> {
    return this.call(method, this.groupPath(), route, options as RawOptions | undefined);
  }

  private operator<R extends OperatorRoute, M extends MethodsOf<OperatorPath<R>>>(
    method: M,
    route: R,
    ...[options]: CallArgs<OperatorPath<R>, M>
  ): Promise<JsonResponse<OperatorPath<R>, M>> {
    return this.call(method, '/api/v1/operator', route, options as RawOptions | undefined);
  }

  /** Raw (non-JSON) request body, e.g. an image Blob (decision #14). */
  private tenantUpload<R extends TenantRoute, M extends MethodsOf<TenantPath<R>>>(
    method: M,
    route: R,
    data: Blob,
    mime: string,
    ...[options]: CallArgs<TenantPath<R>, M>
  ): Promise<JsonResponse<TenantPath<R>, M>> {
    return this.send(this.groupPath() + buildPath(route, options as RawOptions | undefined), {
      method: method.toUpperCase(),
      credentials: 'include',
      headers: { 'content-type': mime },
      body: data,
    });
  }

  private call<T>(
    method: Method,
    prefix: string,
    route: string,
    options: RawOptions = {},
  ): Promise<T> {
    const init: RequestInit = { method: method.toUpperCase(), credentials: 'include' };
    const body = options.body;
    if (body !== undefined) {
      init.headers = { 'content-type': 'application/json' };
      init.body = JSON.stringify(body);
    }
    return this.send<T>(prefix + buildPath(route, options), init);
  }

  private async send<T>(path: string, init: RequestInit): Promise<T> {
    let response: Response;
    try {
      response = await fetch(this.baseUrl + path, init);
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : String(cause);
      throw new ApiError('NETWORK', `cannot reach ${path}: ${detail}`, 0);
    }
    let parsed: unknown;
    try {
      const text = await response.text();
      parsed = text === '' ? undefined : JSON.parse(text);
    } catch {
      parsed = undefined;
    }
    if (!response.ok) {
      const error = (parsed as { error?: { code?: unknown; message?: unknown } } | undefined)
        ?.error;
      const code = typeof error?.code === 'string' ? error.code : 'UNKNOWN';
      const message =
        typeof error?.message === 'string'
          ? error.message
          : `${response.status} ${response.statusText}`;
      throw new ApiError(code, message, response.status);
    }
    return parsed as T;
  }

  // --- Auth and profile ------------------------------------------------------

  login(email: string, password: string) {
    return this.tenant('post', '/auth/login', { body: { email, password } });
  }

  logout() {
    return this.tenant('post', '/auth/logout');
  }

  // Password reset and email verification: forgot always returns ok (no
  // account enumeration); reset/verify consume a single-use emailed token
  // and 400 when it is invalid, expired or already used.

  forgotPassword(email: string) {
    return this.tenant('post', '/auth/forgot', { body: { email } });
  }

  resetPassword(token: string, password: string) {
    return this.tenant('post', '/auth/reset', { body: { token, password } });
  }

  verifyEmail(token: string) {
    return this.tenant('post', '/auth/verify', { body: { token } });
  }

  /** Joint-member invite acceptance (#23): single-use emailed token + the
   * invitee's chosen password; 400 when invalid, expired or already used. */
  acceptInvite(token: string, password: string) {
    return this.tenant('post', '/auth/accept-invite', { body: { token, password } });
  }

  me() {
    return this.tenant('get', '/me');
  }

  /** End an acts-for-member session (#24); a no-op when not acting. */
  stopActing() {
    return this.tenant('post', '/me/stop-acting');
  }

  /** digestFrequency is the offers & wants digest cadence (#17);
   * neighbourhood is free-text locality, null clears it. */
  updateMe(patch: JsonBody<'/api/v1/me', 'patch'>) {
    return this.tenant('patch', '/me', { body: patch });
  }

  statement(currencyId: string, page: { limit?: number; offset?: number } = {}) {
    return this.tenant('get', '/me/statement', {
      query: { currencyId, limit: page.limit, offset: page.offset },
    });
  }

  /** Same-origin href for the CSV statement download (cookie auth). */
  statementCsvUrl(currencyId: string): string {
    return this.groupPath() + buildPath('/me/statement.csv', { query: { currencyId } });
  }

  // Group balances transparency view (#19): 404 unless the group opts in.
  groupBalances(currencyId: string) {
    return this.tenant('get', '/balances', { query: { currencyId } });
  }

  pending() {
    return this.tenant('get', '/me/pending');
  }

  // Profile photo (decision #14 phase 2): upload sends the raw image bytes as
  // the request body with the image's content type — not JSON, not multipart.

  setMyPhoto(data: Blob, mime: string) {
    return this.tenantUpload('post', '/me/photo', data, mime);
  }

  deleteMyPhoto() {
    return this.tenant('delete', '/me/photo');
  }

  // Joint memberships (#23): the persons sharing this membership. Adding an
  // email with no account sends a 7-day invite (an existing account links
  // silently); removal revokes that person's access to this membership and
  // 422s when they are the last one.

  myPersons() {
    return this.tenant('get', '/me/persons');
  }

  addPerson(name: string, email: string) {
    return this.tenant('post', '/me/persons', { body: { name, email } });
  }

  removePerson(id: string) {
    return this.tenant('delete', '/me/persons/{id}', { params: { id } });
  }

  // API tokens (decision #9): personal access tokens for MCP agents/apps.
  // Cookie-session-only routes by design — a token can never manage tokens.
  // The raw value appears exactly once, in the creation response.

  myTokens() {
    return this.tenant('get', '/me/tokens');
  }

  createToken(input: CreateTokenInput) {
    return this.tenant('post', '/me/tokens', { body: input });
  }

  revokeToken(id: string) {
    return this.tenant('delete', '/me/tokens/{id}', { params: { id } });
  }

  // --- Shell chrome (decision #15) ---------------------------------------------

  /** Public, session-aware shell info the app's client-rendered chrome uses. */
  shellInfo() {
    return this.tenant('get', '/shell');
  }

  // --- Directory and trading --------------------------------------------------

  members(filter: Query<'/api/v1/members', 'get'> = {}) {
    return this.tenant('get', '/members', { query: filter });
  }

  member(id: string) {
    return this.tenant('get', '/members/{id}', { params: { id } });
  }

  pay(input: PayInput) {
    return this.tenant('post', '/payments', { body: input });
  }

  invoice(input: InvoiceInput) {
    return this.tenant('post', '/invoices', { body: input });
  }

  // Signed QR payment requests (decision #22): the payee mints an opaque,
  // server-signed payload; the payer decodes it for a verified confirm screen
  // (trusted payee name/amount) and commits via /payments/scan, which is
  // idempotent per payload — a double scan replays the same transaction.

  mintPaymentRequest(input: PaymentRequestInput) {
    return this.tenant('post', '/me/payment-requests', { body: input });
  }

  decodePaymentRequest(payload: string) {
    return this.tenant('get', '/payment-requests/decode', { query: { payload } });
  }

  /** amount only for open-amount requests; fixed ones carry their own. */
  scanPayment(payload: string, amount?: number) {
    const body: JsonBody<'/api/v1/payments/scan', 'post'> = { payload };
    if (amount !== undefined) body.amount = amount;
    return this.tenant('post', '/payments/scan', { body });
  }

  txAction(id: string, action: TxAction) {
    return this.tenant('post', `/transactions/{id}/${action}`, { params: { id } });
  }

  // --- Marketplace and applications --------------------------------------------

  browse(filter: Query<'/api/v1/listings', 'get'> = {}) {
    return this.tenant('get', '/listings', { query: filter });
  }

  postListing(input: ListingInput) {
    return this.tenant('post', '/listings', { body: input });
  }

  /** Owner-only: push the listing's expiry out by the group's shelf life (#18). */
  renewListing(id: string) {
    return this.tenant('post', '/listings/{id}/renew', { params: { id } });
  }

  /** Full-text search within one domain (#18). Public route; a session
   * raises the visibility tier (e.g. members-only pages appear). */
  search(domain: SearchDomain, q: string, opts: { limit?: number; offset?: number } = {}) {
    return this.tenant('get', '/search', {
      query: { domain, q, limit: opts.limit, offset: opts.offset },
    });
  }

  categories() {
    return this.tenant('get', '/categories');
  }

  currencies() {
    return this.tenant('get', '/currencies');
  }

  // Listing photos (decision #14 phase 3): upload sends the raw image bytes
  // as the request body with the image's content type — not JSON, not
  // multipart. Owner-only; the server caps each listing at 5 photos.

  addListingPhoto(listingId: string, data: Blob, mime: string) {
    return this.tenantUpload('post', '/listings/{id}/photos', data, mime, {
      params: { id: listingId },
    });
  }

  removeListingPhoto(listingId: string, imageId: string) {
    return this.tenant('delete', '/listings/{id}/photos/{imageId}', {
      params: { id: listingId, imageId },
    });
  }

  apply(input: ApplicationInput) {
    return this.tenant('post', '/applications', { body: input });
  }

  // --- Admin ---------------------------------------------------------------

  adminMembers(status?: MemberStatus) {
    return this.tenant('get', '/admin/members', { query: { status } });
  }

  adminMemberAction(id: string, action: MemberAction) {
    return this.tenant('post', `/admin/members/{id}/${action}`, { params: { id } });
  }

  adminSetRole(id: string, role: MemberRole) {
    return this.tenant('post', '/admin/members/{id}/role', {
      params: { id },
      body: { role },
    });
  }

  /** Replace a listing's admin-verified badges (#8). */
  adminSetListingBadges(id: string, badges: ListingBadge[]) {
    return this.tenant('put', '/admin/listings/{id}/badges', {
      params: { id },
      body: { badges },
    });
  }

  /** Act for a member (#24): the session presents as them until stopActing;
   * every action is attributed to the admin and audited. */
  actAsMember(id: string) {
    return this.tenant('post', '/admin/members/{id}/act-as', { params: { id } });
  }

  adminPolicies() {
    return this.tenant('get', '/admin/policies');
  }

  adminAddPolicy(input: PolicyInput) {
    return this.tenant('post', '/admin/policies', { body: input });
  }

  adminPatchPolicy(id: string, patch: JsonBody<'/api/v1/admin/policies/{id}', 'patch'>) {
    return this.tenant('patch', '/admin/policies/{id}', { params: { id }, body: patch });
  }

  adminDeletePolicy(id: string) {
    return this.tenant('delete', '/admin/policies/{id}', { params: { id } });
  }

  adminGetBands(currencyId: string) {
    return this.tenant('get', '/admin/demurrage/{currencyId}/bands', {
      params: { currencyId },
    });
  }

  adminSetBands(currencyId: string, bands: DemurrageBand[]) {
    return this.tenant('put', '/admin/demurrage/{currencyId}/bands', {
      params: { currencyId },
      body: { bands },
    });
  }

  /** Demurrage run history, newest first. */
  adminRuns() {
    return this.tenant('get', '/admin/runs');
  }

  adminRestrictions() {
    return this.tenant('get', '/admin/restrictions');
  }

  adminRestrict(memberId: string, reason: string) {
    return this.tenant('post', '/admin/restrictions', { body: { memberId, reason } });
  }

  adminUnrestrict(memberId: string) {
    return this.tenant('delete', '/admin/restrictions/{memberId}', { params: { memberId } });
  }

  adminFlags(currencyId: string) {
    return this.tenant('get', '/admin/flags', { query: { currencyId } });
  }

  /** Dashboard stats for one currency: balance distribution, monthly trade
   *  flow, 30-day velocity and dormant members. */
  adminStats(currencyId: string) {
    return this.tenant('get', '/admin/stats', { query: { currencyId } });
  }

  adminTransactions(filter: TransactionFilter = {}) {
    return this.tenant('get', '/admin/transactions', { query: filter });
  }

  adminReverse(id: string) {
    return this.tenant('post', '/admin/transactions/{id}/reverse', { params: { id } });
  }

  /** Audit log, newest first; the server defaults limit to 50. */
  adminAudit(filter: AuditFilter = {}) {
    return this.tenant('get', '/admin/audit', { query: filter });
  }

  adminCreateCategory(input: JsonBody<'/api/v1/admin/categories', 'post'>) {
    return this.tenant('post', '/admin/categories', { body: input });
  }

  adminUpdateCategory(id: string, patch: JsonBody<'/api/v1/admin/categories/{id}', 'patch'>) {
    return this.tenant('patch', '/admin/categories/{id}', { params: { id }, body: patch });
  }

  /** Delete a category; moveTo recategorises its listings first. */
  adminDeleteCategory(id: string, moveTo?: string) {
    return this.tenant('delete', '/admin/categories/{id}', {
      params: { id },
      query: { moveTo },
    });
  }

  // --- CMS content (decision #13) --------------------------------------------

  adminPages() {
    return this.tenant('get', '/admin/pages');
  }

  adminCreatePage(input: PageInput) {
    return this.tenant('post', '/admin/pages', { body: input });
  }

  adminUpdatePage(id: string, patch: JsonBody<'/api/v1/admin/pages/{id}', 'patch'>) {
    return this.tenant('patch', '/admin/pages/{id}', { params: { id }, body: patch });
  }

  adminDeletePage(id: string) {
    return this.tenant('delete', '/admin/pages/{id}', { params: { id } });
  }

  // CMS images (decision #14): upload sends the raw image bytes as the request
  // body with the image's content type — not JSON, not multipart.

  adminImages() {
    return this.tenant('get', '/admin/images');
  }

  adminUploadImage(data: Blob, mime: string) {
    return this.tenantUpload('post', '/admin/images', data, mime);
  }

  adminDeleteImage(id: string) {
    return this.tenant('delete', '/admin/images/{id}', { params: { id } });
  }

  // Group skinning (#15): one brand image per slot (logo | header),
  // replace-on-upload; the current state is the brand-filtered image list.

  adminBrandImages() {
    return this.tenant('get', '/admin/images', { query: { ownerKind: 'brand' } });
  }

  setBrandImage(slot: BrandSlot, data: Blob, mime: string) {
    return this.tenantUpload('put', '/admin/branding/{slot}', data, mime, {
      params: { slot },
    });
  }

  deleteBrandImage(slot: BrandSlot) {
    return this.tenant('delete', '/admin/branding/{slot}', { params: { slot } });
  }

  // Email templates and per-group sender (decision #16): PUT stores a group
  // override for the kind, DELETE reverts it to the built-in default;
  // emailFrom: null on the group PATCH clears the per-group sender so
  // delivery falls back to the instance-wide address.

  adminEmailTemplates() {
    return this.tenant('get', '/admin/email-templates');
  }

  putEmailTemplate(
    kind: EmailTemplateKind,
    input: JsonBody<'/api/v1/admin/email-templates/{kind}', 'put'>,
  ) {
    return this.tenant('put', '/admin/email-templates/{kind}', {
      params: { kind },
      body: input,
    });
  }

  deleteEmailTemplate(kind: EmailTemplateKind) {
    return this.tenant('delete', '/admin/email-templates/{kind}', { params: { kind } });
  }

  adminGroup() {
    return this.tenant('get', '/admin/group');
  }

  /** settings replaces the whole object; absent keys → platform defaults. */
  patchAdminGroup(patch: JsonBody<'/api/v1/admin/group', 'patch'>) {
    return this.tenant('patch', '/admin/group', { body: patch });
  }

  // Ad-hoc broadcast (decision #17): markdown body, one email per person on
  // an active membership, queued through the standard outbox. No storage of
  // its own — the email_events log records what was sent to whom.

  adminBroadcast(subject: string, body: string) {
    return this.tenant('post', '/admin/broadcast', { body: { subject, body } });
  }

  adminNews() {
    return this.tenant('get', '/admin/news');
  }

  adminCreateNews(input: NewsInput) {
    return this.tenant('post', '/admin/news', { body: input });
  }

  adminUpdateNews(id: string, patch: JsonBody<'/api/v1/admin/news/{id}', 'patch'>) {
    return this.tenant('patch', '/admin/news/{id}', { params: { id }, body: patch });
  }

  adminDeleteNews(id: string) {
    return this.tenant('delete', '/admin/news/{id}', { params: { id } });
  }

  // --- Operator (platform level, outside any tenant; decision #21) -----------

  operatorLogin(email: string, password: string) {
    return this.operator('post', '/login', { body: { email, password } });
  }

  operatorGroups() {
    return this.operator('get', '/groups');
  }

  operatorSummary() {
    return this.operator('get', '/summary');
  }

  provisionGroup(input: CreateGroupInput) {
    return this.operator('post', '/groups', { body: input });
  }

  patchOperatorGroup(id: string, patch: OperatorGroupPatch) {
    return this.operator('patch', '/groups/{id}', { params: { id }, body: patch });
  }

  addGroupDomain(id: string, hostname: string) {
    return this.operator('post', '/groups/{id}/domains', {
      params: { id },
      body: { hostname },
    });
  }

  removeGroupDomain(id: string, hostname: string) {
    return this.operator('delete', '/groups/{id}/domains/{hostname}', {
      params: { id, hostname },
    });
  }
}
