import type { APIRoute } from 'astro';
import { getEnforcedRefId, jsonResponse } from '../../lib/server-proxy';

export const prerender = false;

export const GET: APIRoute = async () =>
  jsonResponse({
    ok: true,
    service: 'otp-radar-web',
    refConfigured: Boolean(getEnforcedRefId()),
    timestamp: new Date().toISOString(),
  });
