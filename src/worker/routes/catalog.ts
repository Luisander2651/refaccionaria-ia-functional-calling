import { Hono } from 'hono';
import { type CatalogBrandList, type CatalogPartList, CatalogQuery } from '../../../shared/catalog';
import type { ApiError } from '../../../shared/errors';
import type { AppEnv } from '../env';
import { listCatalogBrands, searchCatalog } from '../services/catalog';

/**
 * /api/catalog (spec 009): the public catalog, GET only, no session (funcionamiento §4). Already
 * behind the `/api` rate limit (spec 003). Any other method has no route and answers 404.
 */
export const catalogRoutes = new Hono<AppEnv>()
  .get('/parts', async (c) => {
    const q = CatalogQuery.safeParse(c.req.query());
    if (!q.success) return c.json<ApiError>({ error: 'invalid_request' }, 400);
    return c.json<CatalogPartList>(await searchCatalog(c.env, q.data));
  })
  .get('/brands', async (c) => c.json<CatalogBrandList>(await listCatalogBrands(c.env)));
