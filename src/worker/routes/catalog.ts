import { Hono } from 'hono';
import {
  type CatalogBrandList,
  type CatalogPartAnswer,
  type CatalogPartList,
  CatalogQuery,
} from '../../../shared/catalog';
import type { ApiError } from '../../../shared/errors';
import type { AppEnv } from '../env';
import { getCatalogPart, listCatalogBrands, searchCatalog } from '../services/catalog';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  // Spec 010: unknown, inactive and malformed ids all answer the same 404 (decision 019).
  .get('/parts/:id', async (c) => {
    const id = c.req.param('id');
    const answer = UUID.test(id) ? await getCatalogPart(c.env, id) : null;
    if (!answer) return c.json<ApiError>({ error: 'not_found' }, 404);
    return c.json<CatalogPartAnswer>(answer);
  })
  .get('/brands', async (c) => c.json<CatalogBrandList>(await listCatalogBrands(c.env)));
