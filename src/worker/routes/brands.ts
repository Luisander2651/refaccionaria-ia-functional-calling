import { Hono } from 'hono';
import {
  type Brand,
  BrandBody,
  type BrandDuplicate,
  type BrandInUse,
  type BrandList,
} from '../../../shared/brands';
import type { ApiError } from '../../../shared/errors';
import type { AppEnv } from '../env';
import {
  type BrandResult,
  createBrand,
  deleteBrand,
  listBrandsWithCounts,
  renameBrand,
} from '../services/brands';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reads and validates `{ name }`; null when the body is not JSON or out of the contract. */
async function readBody(req: { json: () => Promise<unknown> }): Promise<string | null> {
  const parsed = BrandBody.safeParse(await req.json().catch(() => null));
  return parsed.success ? parsed.data.name : null;
}

/**
 * /api/admin/brands (spec 007). Mounted under `adminRoutes` (requireAdmin, S-01); mutating
 * requests already passed the Origin check (S-04) and the rate limit (spec 003).
 */
export const brandRoutes = new Hono<AppEnv>()
  .get('/', async (c) => c.json<BrandList>({ brands: await listBrandsWithCounts(c.env) }))
  .post('/', async (c) => {
    const name = await readBody(c.req);
    if (name === null) return c.json<ApiError>({ error: 'invalid_request' }, 400);
    return answer(c, await createBrand(c.env, name), 201);
  })
  .patch('/:id', async (c) => {
    const id = c.req.param('id');
    if (!UUID.test(id)) return c.json<ApiError>({ error: 'not_found' }, 404);
    const name = await readBody(c.req);
    if (name === null) return c.json<ApiError>({ error: 'invalid_request' }, 400);
    return answer(c, await renameBrand(c.env, id, name), 200);
  })
  .delete('/:id', async (c) => {
    const id = c.req.param('id');
    if (!UUID.test(id)) return c.json<ApiError>({ error: 'not_found' }, 404);
    const r = await deleteBrand(c.env, id);
    if (r.kind === 'not_found') return c.json<ApiError>({ error: 'not_found' }, 404);
    if (r.kind === 'in_use')
      return c.json<BrandInUse>({ error: 'brand_in_use', parts: r.parts }, 409);
    return c.body(null, 204);
  });

function answer(
  c: { json: <T>(body: T, status: 200 | 201 | 400 | 404 | 409) => Response },
  r: BrandResult,
  okStatus: 200 | 201,
): Response {
  switch (r.kind) {
    case 'ok':
      return c.json<Brand>(r.brand, okStatus);
    case 'invalid':
      return c.json<ApiError>({ error: 'invalid_request' }, 400);
    case 'duplicate':
      return c.json<BrandDuplicate>({ error: 'duplicate', brand: r.brand }, 409);
    case 'not_found':
      return c.json<ApiError>({ error: 'not_found' }, 404);
  }
}
