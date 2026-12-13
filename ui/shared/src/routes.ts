// Route typing over the generated `paths` (#29): the server's route schemas
// are the one source of every request and response shape. The client names
// a route by its OpenAPI key and gets its method, path params, query, body
// and success body from api-types.ts — nothing is restated at the call site.

import type { paths } from './api-types.js';

export type Method = 'get' | 'put' | 'post' | 'patch' | 'delete';

/** The methods a path defines (the generator emits `?: never` for the rest). */
export type MethodsOf<P extends keyof paths> = {
  [M in Method]-?: [NonNullable<paths[P][M]>] extends [never] ? never : M;
}[Method];

type Operation<P extends keyof paths, M extends Method> = NonNullable<paths[P][M]>;

type Success<R> = R extends { 200: infer S } ? S : R extends { 201: infer S } ? S : never;

/** The JSON success (200, else 201) body of a route. */
export type JsonResponse<P extends keyof paths, M extends MethodsOf<P>> =
  JsonContent<Success<Operation<P, M>['responses']>>;

/** The JSON request body of a route; never when it takes none. */
export type JsonBody<P extends keyof paths, M extends MethodsOf<P>> = JsonContent<
  NonNullable<Operation<P, M>['requestBody']>
>;

type JsonContent<T> = [T] extends [never]
  ? never
  : T extends { content: { 'application/json': infer B } }
    ? B
    : never;

type Params<P extends keyof paths, M extends MethodsOf<P>> = Operation<P, M>['parameters'];

/** Path params of a route, e.g. {id} in /members/{id}; never when none. */
export type PathParams<P extends keyof paths, M extends MethodsOf<P>> = NonNullable<
  Params<P, M>['path']
>;

/** Query of a route. Optional keys also take undefined, which is omitted
 * from the URL, so filters pass straight through. */
export type Query<P extends keyof paths, M extends MethodsOf<P>> = Loose<
  NonNullable<Params<P, M>['query']>
>;

type Loose<Q> = { [K in keyof Q]: Q[K] | ({} extends Pick<Q, K> ? undefined : never) };

type Has<T> = [T] extends [never] ? false : true;

/** What a call to a route needs besides method and route: params when the
 * path has any, query when it takes one, body when it has a JSON body. */
export type CallOptions<P extends keyof paths, M extends MethodsOf<P>> = (Has<
  PathParams<P, M>
> extends true
  ? { params: PathParams<P, M> }
  : { params?: never }) &
  (Has<NonNullable<Params<P, M>['query']>> extends true
    ? undefined extends Params<P, M>['query']
      ? { query?: Query<P, M> }
      : { query: Query<P, M> }
    : { query?: never }) &
  (Has<JsonBody<P, M>> extends true
    ? undefined extends Operation<P, M>['requestBody']
      ? { body?: JsonBody<P, M> }
      : { body: JsonBody<P, M> }
    : { body?: never });

/** Options as a rest tuple: omittable when nothing in them is required. */
export type CallArgs<P extends keyof paths, M extends MethodsOf<P>> =
  {} extends CallOptions<P, M> ? [options?: CallOptions<P, M>] : [options: CallOptions<P, M>];

type TenantKey<K> = K extends `/api/v1/g/${string}` | `/api/v1/operator${string}`
  ? never
  : K extends `/api/v1${infer R}`
    ? R
    : never;

/** Group-scoped routes, relative to the tenancy prefix (hostname mode or
 * /g/{slug}, chosen at runtime). */
export type TenantRoute = TenantKey<keyof paths>;
export type TenantPath<R extends TenantRoute> = Extract<`/api/v1${R}`, keyof paths>;

/** Platform operator routes, relative to /api/v1/operator (#21). */
export type OperatorRoute = keyof paths extends infer K
  ? K extends `/api/v1/operator${infer R}`
    ? R
    : never
  : never;
export type OperatorPath<R extends OperatorRoute> = Extract<`/api/v1/operator${R}`, keyof paths>;

/** Untyped view of CallOptions, for the runtime. */
export interface RawOptions {
  params?: Record<string, string | number>;
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
}

/** Fill {name} path params (encoded) and append the defined query values. */
export function buildPath(route: string, options: RawOptions = {}): string {
  const path = route.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = options.params?.[name];
    if (value === undefined) throw new Error(`missing path param ${name} for ${route}`);
    return encodeURIComponent(String(value));
  });
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined) query.set(key, String(value));
  }
  const search = query.toString();
  return search === '' ? path : `${path}?${search}`;
}
