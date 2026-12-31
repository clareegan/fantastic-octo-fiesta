import { requireOwner } from './auth.js'

export class HttpError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message)
    this.status = status
    this.code = code
    this.extra = extra
  }
}

function corsHeaders(request) {
  const headers = { 'Cache-Control': 'no-store', Vary: 'Origin' }
  const origin = request.headers.get('origin')
  const allowed = (process.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean)
  if (origin && allowed.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin
    headers['Access-Control-Allow-Methods'] = 'GET, POST, PATCH, OPTIONS'
    headers['Access-Control-Allow-Headers'] = 'Authorization, Content-Type'
    headers['Access-Control-Max-Age'] = '600'
  }
  return headers
}

export function preflight(request) {
  return new Response(null, { status: 204, headers: corsHeaders(request) })
}

/** Wraps a route: only the owner gets in, and every answer is JSON with CORS headers. */
export function ownerRoute(handler) {
  return async (request) => {
    const headers = corsHeaders(request)
    try {
      const user = await requireOwner(request)
      return Response.json(await handler(request, user), { headers })
    } catch (error) {
      if (error instanceof HttpError) {
        return Response.json(
          { error: { code: error.code, message: error.message, ...error.extra } },
          { status: error.status, headers },
        )
      }
      // Name and code only: messages from mail servers can contain addresses or content.
      console.error('Unexpected error', error?.name, error?.code)
      return Response.json(
        { error: { code: 'INTERNAL', message: 'Something went wrong on the mail server.' } },
        { status: 500, headers },
      )
    }
  }
}

export async function readJson(request) {
  let body
  try {
    body = await request.json()
  } catch {
    throw new HttpError(400, 'BAD_REQUEST', 'The request body must be JSON.')
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'BAD_REQUEST', 'The request body must be a JSON object.')
  }
  return body
}

export function parseUid(value) {
  const uid = Number(value)
  if (!Number.isInteger(uid) || uid < 1 || uid > 0xffffffff) {
    throw new HttpError(400, 'BAD_REQUEST', 'uid must be a positive whole number.')
  }
  return uid
}
