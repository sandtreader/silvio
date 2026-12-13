# @silvio/ui-shared

Shared TypeScript library for the Silvio LETS UIs (`ui/member`, `ui/admin`
and `ui/operator`). Deliberately free of React and MUI so all the apps can
consume it.

## Contents

- `src/client.ts` — `ApiClient`, a typed HTTP client over global `fetch` for
  the Silvio REST API. Same-origin cookie sessions (`credentials: 'include'`);
  supports hostname-based tenancy by default with the `/api/v1/g/{slug}` path
  prefix as a fallback (`group` option). Covers auth/profile (including
  password reset, verification and invites), directory, household persons,
  payments/invoices, signed QR payment requests, transaction actions, API
  tokens, marketplace listings and photos, categories, search, group
  balances, the app-shell info endpoint, applications, the admin endpoints
  (members, act-as, policies, demurrage bands, restrictions, flags,
  transactions/reversals, categories, CMS pages/news/images, branding,
  email templates, broadcast, settings, audit) and platform operator
  endpoints (login, provisioning, group management).
  Every failure — HTTP error, network failure, malformed body — surfaces as
  `ApiError` (`code`, `message`, `status`).
  Each method names its route by OpenAPI key (`this.tenant('get',
  '/members/{id}', { params: { id } })`), so method, path params, query, body
  and result type all come from `api-types.ts` and nothing is restated at the
  call site (decision #29). A mistyped route or a changed server schema is a
  `tsc` error here, not a runtime surprise.
- `src/routes.ts` — the route typing behind that (`JsonResponse`, `JsonBody`,
  `Query`, `CallOptions`, `TenantRoute`, `OperatorRoute`) and `buildPath`.
  Request input types (`PayInput`, `TransactionFilter`, …) are aliases of
  these, not hand-written.
- `src/money.ts` — `formatAmount` and `parseAmount`. Amounts are integer
  minor units; conversion to/from decimal text is pure string arithmetic,
  never float multiplication.
- `src/types.ts` — response types derived from the generated OpenAPI types:
  re-exports of `components['schemas']` (with a few renames the UIs use, e.g.
  `DirectoryMember` for the wire schema `PublicMember`) and unions projected
  from them (e.g. `TxState = Transaction['state']`). The server publishes
  full response schemas, so nothing here is hand-written.
- `src/api-types.ts` — request/path/response types generated from
  `openapi.json` by `openapi-typescript`.

## Build

```sh
npm install
npm run build     # tsc -> dist/ (consumed by member and admin via file:../shared)
```

All three apps depend on this package as `file:../shared`, so it must be
built before installing or building them.

## Regenerating the API types

The server emits `openapi.json` into this directory:

```sh
cd ../../server && npm run openapi   # writes ui/shared/openapi.json
cd ../ui/shared && npm run generate  # openapi-typescript -> src/api-types.ts
npm run build
```

CI regenerates both files and fails if they differ from what is committed.

## Other scripts

```sh
npm run check   # typecheck, including the type-level tests in test/routes.test.ts
npm test        # vitest run
```

## License

AGPL-3.0-or-later — see [LICENSE.md](../../LICENSE.md) at the repository root.
