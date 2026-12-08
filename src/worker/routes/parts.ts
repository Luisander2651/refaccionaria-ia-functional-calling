import { Hono } from 'hono';
import type { ApiError } from '../../../shared/errors';
import {
  CreatePartBody,
  type InvalidPrice,
  type PartAnswer,
  type PartDetail,
  type PartError,
  type PartList,
  PartListQuery,
  PartStateBody,
  UpdatePartBody,
} from '../../../shared/parts';
import type { AppEnv } from '../env';
import { readPartHistory } from '../services/audit';
import {
  createPart,
  getPart,
  listParts,
  type PartResult,
  setPartActive,
  updatePart,
} from '../services/parts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Json = { json: <T>(body: T, status: 200 | 201 | 400 | 404 | 409) => Response };

function answer(c: Json, r: PartResult, okStatus: 200 | 201): Response {
  switch (r.kind) {
    case 'ok':
      return c.json<PartAnswer>({ part: r.part }, okStatus);
    case 'invalid':
      return c.json<ApiError>({ error: 'invalid_request' }, 400);
    case 'invalid_price':
      return c.json<InvalidPrice>({ error: 'invalid_price', reason: r.reason }, 400);
    case 'brand_not_found':
      return c.json<PartError>({ error: 'brand_not_found' }, 404);
    case 'not_found':
      return c.json<ApiError>({ error: 'not_found' }, 404);
    case 'stale':
      return c.json<PartError>({ error: 'stale' }, 409);
    case 'already':
      return c.json<PartError>({ error: 'already' }, 409);
  }
}

async function body<T>(
  req: { json: () => Promise<unknown> },
  schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false } },
): Promise<T | null> {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  return parsed.success ? parsed.data : null;
}

/**
 * /api/admin/parts (spec 008). Under `adminRoutes` (requireAdmin, S-01); mutating requests
 * already passed the Origin check and the rate limit. No route deletes a part (decision 019).
 */
export const partRoutes = new Hono<AppEnv>()
  .get('/', async (c) => {
    const q = PartListQuery.safeParse(c.req.query());
    if (!q.success) return c.json<ApiError>({ error: 'invalid_request' }, 400);
    return c.json<PartList>(await listParts(c.env, q.data));
  })
  .get('/:id', async (c) => {
    const id = c.req.param('id');
    const part = UUID.test(id) ? await getPart(c.env, id) : null;
    if (!part) return c.json<ApiError>({ error: 'not_found' }, 404);
    return c.json<PartDetail>({ part, history: await readPartHistory(c.env, id) });
  })
  .post('/', async (c) => {
    const b = await body(c.req, CreatePartBody);
    if (!b) return c.json<ApiError>({ error: 'invalid_request' }, 400);
    return answer(c, await createPart(c.env, c.get('session'), b), 201);
  })
  .patch('/:id', async (c) => {
    const id = c.req.param('id');
    if (!UUID.test(id)) return c.json<ApiError>({ error: 'not_found' }, 404);
    const b = await body(c.req, UpdatePartBody);
    if (!b) return c.json<ApiError>({ error: 'invalid_request' }, 400);
    return answer(c, await updatePart(c.env, c.get('session'), id, b), 200);
  })
  .post('/:id/deactivate', (c) => setActive(c, false))
  .post('/:id/reactivate', (c) => setActive(c, true));

async function setActive(
  c: Json & {
    req: { param: (k: 'id') => string; json: () => Promise<unknown> };
    env: AppEnv['Bindings'];
    get: (k: 'session') => AppEnv['Variables']['session'];
  },
  active: boolean,
): Promise<Response> {
  const id = c.req.param('id');
  if (!UUID.test(id)) return c.json<ApiError>({ error: 'not_found' }, 404);
  const b = await body(c.req, PartStateBody);
  if (!b) return c.json<ApiError>({ error: 'invalid_request' }, 400);
  return answer(
    c,
    await setPartActive(c.env, c.get('session'), id, active, b.expectedUpdatedAt),
    200,
  );
}
