import type { APIRoute } from 'astro';
import { getGrizzlyProvider, handleApiError, jsonResponse } from '../../../../lib/server-proxy';

export const prerender = false;

export const GET: APIRoute = async ({ request, params }) => {
  const apiKey = request.headers.get('X-Provider-Key')?.trim();
  if (!apiKey) {
    return jsonResponse({ error: 'BAD_KEY', message: 'Missing X-Provider-Key header.' }, 401);
  }

  const activationId = params.id?.trim();
  if (!activationId) {
    return jsonResponse({ error: 'INVALID_PARAMS', message: 'Missing activation ID.' }, 400);
  }

  try {
    const provider = getGrizzlyProvider();
    const status = await provider.getStatus(apiKey, activationId);
    return jsonResponse({ activationId, ...status });
  } catch (err) {
    return handleApiError(err);
  }
};

export const POST: APIRoute = async ({ request, params }) => {
  const apiKey = request.headers.get('X-Provider-Key')?.trim();
  if (!apiKey) {
    return jsonResponse({ error: 'BAD_KEY', message: 'Missing X-Provider-Key header.' }, 401);
  }

  const activationId = params.id?.trim();
  if (!activationId) {
    return jsonResponse({ error: 'INVALID_PARAMS', message: 'Missing activation ID.' }, 400);
  }

  let body: { action?: string };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'INVALID_PARAMS', message: 'Invalid JSON request body.' }, 400);
  }

  if (body.action !== 'COMPLETE' && body.action !== 'CANCEL') {
    return jsonResponse(
      { error: 'INVALID_PARAMS', message: 'action must be "COMPLETE" or "CANCEL".' },
      400
    );
  }

  try {
    const provider = getGrizzlyProvider();
    await provider.setStatus(apiKey, activationId, body.action);
    return jsonResponse({ ok: true, activationId, action: body.action });
  } catch (err) {
    return handleApiError(err);
  }
};
