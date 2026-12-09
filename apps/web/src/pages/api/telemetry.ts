import type { APIRoute } from 'astro';
import { jsonResponse } from '../../lib/server-proxy';

export const prerender = false;

const ALLOWED_PROVIDERS = new Set(['grizzly', '5sim', 'sms-activate']);
const ALLOWED_OUTCOMES = new Set(['SUCCESS', 'TIMEOUT', 'CANCELED', 'NO_NUMBERS']);

export const POST: APIRoute = async ({ request }) => {
  let raw: Record<string, unknown>;
  try {
    raw = await request.json();
  } catch {
    return jsonResponse({ error: 'INVALID_PARAMS', message: 'Invalid JSON payload.' }, 400);
  }

  if (
    typeof raw.provider !== 'string' ||
    !ALLOWED_PROVIDERS.has(raw.provider) ||
    typeof raw.service !== 'string' ||
    typeof raw.country !== 'string' ||
    typeof raw.outcome !== 'string' ||
    !ALLOWED_OUTCOMES.has(raw.outcome)
  ) {
    return jsonResponse({ error: 'INVALID_PARAMS', message: 'Invalid telemetry event schema.' }, 400);
  }

  // Strictly zero-PII acknowledgment stub for MVP (V1 persists into D1/DB)
  return jsonResponse({ ok: true, recorded: false });
};
