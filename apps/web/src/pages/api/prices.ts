import type { APIRoute } from 'astro';
import { isBlockedDomesticService, resolveService } from '@otp-radar/core';
import { getFreshOrCachedSnapshot, jsonResponse } from '../../lib/server-proxy';

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
  const query = url.searchParams.get('q')?.trim().toLowerCase();
  if (query && isBlockedDomesticService(query)) {
    return jsonResponse({ error: 'BLOCKED_REGION', message: 'Service not supported.' }, 403);
  }

  const snapshot = await getFreshOrCachedSnapshot();
  const cacheHeaders = {
    'Cache-Control': 'public, s-maxage=900, stale-while-revalidate=3600',
  };

  if (query) {
    const svc = resolveService(query);
    if (svc) {
      return jsonResponse(
        {
          updatedAt: snapshot.updatedAt,
          source: snapshot.source,
          service: svc.slug,
          quotes: snapshot.quotesByService[svc.slug] ?? [],
        },
        200,
        cacheHeaders
      );
    }
  }

  return jsonResponse(snapshot, 200, cacheHeaders);
};
