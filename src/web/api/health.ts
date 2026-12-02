import { HealthResponse } from '../../../shared/health';

/** Calls GET /api/health and validates the answer with the shared contract (A-6). */
export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch('/api/health');
  if (!res.ok) throw new Error(`health check failed: ${res.status}`);
  return HealthResponse.parse(await res.json());
}
