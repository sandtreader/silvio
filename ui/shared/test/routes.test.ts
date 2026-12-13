// Type-level tests for the route typing the client is built on (#29). They
// run as tests (trivially) but their real assertions are checked by
// `npm run check`: each @ts-expect-error must stay an error.

import { describe, expectTypeOf, it } from 'vitest';
import type { paths } from '../src/api-types.js';
import { ApiClient } from '../src/client.js';
import type {
  CallOptions,
  JsonBody,
  JsonResponse,
  MethodsOf,
  OperatorRoute,
  Query,
  TenantRoute,
} from '../src/routes.js';

type Returns<K extends keyof ApiClient> = ApiClient[K] extends (
  ...args: never[]
) => Promise<infer R>
  ? R
  : never;

type Json<
  P extends keyof paths,
  M extends keyof paths[P],
  S extends number,
> = paths[P][M] extends {
  responses: { [K in S]: { content: { 'application/json': infer B } } };
}
  ? B
  : never;

describe('route keys', () => {
  it('tenant routes are the hostname-mode paths without /api/v1', () => {
    expectTypeOf<'/me'>().toMatchTypeOf<TenantRoute>();
    expectTypeOf<'/members/{id}'>().toMatchTypeOf<TenantRoute>();
    // @ts-expect-error a mistyped route is not a route
    const typo: TenantRoute = '/mee';
    // @ts-expect-error operator routes are not tenant routes
    const operator: TenantRoute = '/operator/summary';
    // @ts-expect-error the /g/{slug} mirror is added at runtime, not typed
    const mirror: TenantRoute = '/g/{slug}/me';
    void [typo, operator, mirror];
  });

  it('operator routes are the paths under /api/v1/operator', () => {
    expectTypeOf<'/summary'>().toMatchTypeOf<OperatorRoute>();
    // @ts-expect-error a mistyped route is not a route
    const typo: OperatorRoute = '/summery';
    void typo;
  });

  it('only the methods a path defines are offered', () => {
    expectTypeOf<MethodsOf<'/api/v1/operator/summary'>>().toEqualTypeOf<'get'>();
    expectTypeOf<MethodsOf<'/api/v1/me'>>().toEqualTypeOf<'get' | 'patch'>();
  });
});

describe('request and response shapes come from the generated paths', () => {
  it('JsonResponse is the success body, 200 or 201', () => {
    expectTypeOf<JsonResponse<'/api/v1/operator/summary', 'get'>>().toEqualTypeOf<
      Json<'/api/v1/operator/summary', 'get', 200>
    >();
    expectTypeOf<JsonResponse<'/api/v1/me/tokens', 'post'>>().toEqualTypeOf<
      Json<'/api/v1/me/tokens', 'post', 201>
    >();
  });

  it('JsonBody is the JSON request body', () => {
    expectTypeOf<JsonBody<'/api/v1/operator/groups/{id}', 'patch'>>().toEqualTypeOf<
      paths['/api/v1/operator/groups/{id}']['patch']['requestBody']['content']['application/json']
    >();
  });

  it('call options require path params and body, and reject unknown fields', () => {
    const ok: CallOptions<'/api/v1/operator/groups/{id}', 'patch'> = {
      params: { id: 'g1' },
      body: { name: 'x' },
    };
    // @ts-expect-error path params are required
    const noParams: CallOptions<'/api/v1/operator/groups/{id}', 'patch'> = {
      body: { name: 'x' },
    };
    const badBody: CallOptions<'/api/v1/operator/groups/{id}', 'patch'> = {
      params: { id: 'g1' },
      // @ts-expect-error not a field of the request body
      body: { nmae: 'x' },
    };
    // @ts-expect-error no body on a GET
    const getBody: CallOptions<'/api/v1/me', 'get'> = { body: {} };
    void [ok, noParams, badBody, getBody];
  });

  it('query values may be passed as undefined and are typed per route', () => {
    const query: Query<'/api/v1/admin/audit', 'get'> = { action: undefined, limit: 10 };
    // @ts-expect-error not a query parameter of this route
    const bad: Query<'/api/v1/admin/audit', 'get'> = { nope: 'x' };
    void [query, bad];
  });
});

describe('client methods return the generated response types', () => {
  it('operator', () => {
    expectTypeOf<Returns<'operatorSummary'>>().toEqualTypeOf<
      JsonResponse<'/api/v1/operator/summary', 'get'>
    >();
    expectTypeOf<Returns<'provisionGroup'>>().toEqualTypeOf<
      JsonResponse<'/api/v1/operator/groups', 'post'>
    >();
  });

  it('tenant', () => {
    expectTypeOf<Returns<'me'>>().toEqualTypeOf<JsonResponse<'/api/v1/me', 'get'>>();
    expectTypeOf<Returns<'createToken'>>().toEqualTypeOf<
      JsonResponse<'/api/v1/me/tokens', 'post'>
    >();
    expectTypeOf<Returns<'adminAudit'>>().toEqualTypeOf<
      JsonResponse<'/api/v1/admin/audit', 'get'>
    >();
  });
});
