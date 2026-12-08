import { AuditPage, type AuditQuery } from '../../../shared/audit';

export type AuditResult =
  | { kind: 'ok'; page: AuditPage }
  | { kind: 'unauthorized' }
  | { kind: 'error' };

/** GET /api/admin/audit. Only the defined fields go in the query string; the answer is validated (A-6). */
export async function fetchAudit(query: AuditQuery): Promise<AuditResult> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, String(value));
  }
  const qs = params.toString();
  try {
    const res = await fetch(`/api/admin/audit${qs ? `?${qs}` : ''}`, {
      credentials: 'same-origin',
    });
    if (res.status === 401) return { kind: 'unauthorized' };
    if (res.status !== 200) return { kind: 'error' };
    const parsed = AuditPage.safeParse(await res.json());
    return parsed.success ? { kind: 'ok', page: parsed.data } : { kind: 'error' };
  } catch {
    return { kind: 'error' };
  }
}
