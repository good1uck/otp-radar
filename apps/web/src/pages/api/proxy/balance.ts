import type { APIRoute } from 'astro';
import { getGrizzlyProvider, handleApiError, jsonResponse } from '../../../lib/server-proxy';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
  const apiKey = request.headers.get('X-Provider-Key')?.trim();
  if (!apiKey) {
    return jsonResponse({ error: 'BAD_KEY', message: 'Missing X-Provider-Key header.' }, 401);
  }

  try {
    const provider = getGrizzlyProvider();
    const balanceUsd = await provider.getBalance(apiKey);
    return jsonResponse({ provider: provider.name, balanceUsd });
  } catch (err) {
    return handleApiError(err);
  }
};
