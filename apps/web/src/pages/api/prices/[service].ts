import type { APIRoute } from 'astro';
import { isBlockedDomesticService, resolveService } from '@otp-radar/core';
import { getFreshOrCachedSnapshot, jsonResponse } from '../../../lib/server-proxy';

export const prerender = false;

export const GET: APIRoute = async ({ params }) => {
  const serviceParam = params.service?.trim() ?? '';
  if (!serviceParam || isBlockedDomesticService(serviceParam)) {
    return jsonResponse({ error: 'BLOCKED_REGION', message: 'Service not supported.' }, 403);
  }

  const svc = resolveService(serviceParam);
  const slug = svc?.slug ?? serviceParam.toLowerCase();
  const snapshot = await getFreshOrCachedSnapshot();

  return jsonResponse(
    {
      updatedAt: snapshot.updatedAt,
      source: snapshot.source,
      service: slug,
      quotes: snapshot.quotesByService[slug] ?? [],
    },
    200,
    { 'Cache-Control': 'public, s-maxage=900, stale-while-revalidate=3600' }
  );
};
