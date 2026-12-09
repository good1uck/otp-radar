import type { APIRoute } from 'astro';
import { isBlockedCountry, isBlockedDomesticService } from '@otp-radar/core';
import {
  checkIpRateLimit,
  getEnforcedRefId,
  getGrizzlyProvider,
  handleApiError,
  jsonResponse,
} from '../../../lib/server-proxy';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const apiKey = request.headers.get('X-Provider-Key')?.trim();
  if (!apiKey) {
    return jsonResponse({ error: 'BAD_KEY', message: 'Missing X-Provider-Key header.' }, 401);
  }

  if (!checkIpRateLimit(request)) {
    return jsonResponse(
      {
        error: 'RATE_LIMITED',
        message: 'Rate limit exceeded (max 20 number acquisitions per minute per IP).',
      },
      429
    );
  }

  let body: { service?: string; country?: string; maxPrice?: number };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'INVALID_PARAMS', message: 'Invalid JSON request body.' }, 400);
  }

  const service = body.service?.trim();
  const country = body.country?.trim();
  if (!service || !country) {
    return jsonResponse(
      { error: 'INVALID_PARAMS', message: 'Both "service" and "country" are required.' },
      400
    );
  }
  if (isBlockedDomesticService(service) || isBlockedCountry(country)) {
    return jsonResponse(
      { error: 'BLOCKED_REGION', message: 'Requested region or service is not supported.' },
      403
    );
  }

  try {
    const provider = getGrizzlyProvider();
    // SECURITY INVARIANT: Always inject server-side REF_ID, ignoring any client input.
    const activation = await provider.requestNumber({
      apiKey,
      service,
      country,
      maxPrice: typeof body.maxPrice === 'number' && body.maxPrice > 0 ? body.maxPrice : undefined,
      refId: getEnforcedRefId(),
    });
    return jsonResponse(activation);
  } catch (err) {
    return handleApiError(err);
  }
};
