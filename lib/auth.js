import { HttpError } from './http.js'

const INTROSPECT_URL = 'https://core.blink.new/api/auth/introspect'

/** Same check as verifyToken() in @blinkdotnew/sdk, which only accepts tokens of this project. */
async function verifyBlinkToken(token, projectId) {
  let response
  try {
    response = await fetch(INTROSPECT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'x-blink-project-id': projectId,
      },
      signal: AbortSignal.timeout(8000),
    })
  } catch {
    throw new HttpError(503, 'AUTH_UNAVAILABLE', "Couldn't reach Blink to check your sign-in. Try again.")
  }
  if (response.status >= 500) {
    throw new HttpError(503, 'AUTH_UNAVAILABLE', "Couldn't reach Blink to check your sign-in. Try again.")
  }
  const result = await response.json().catch(() => null)
  const ok = response.ok && result?.valid === true && result.projectId === projectId && result.userId
  return ok ? result : null
}

/** Lets in one person only. Anything missing or unexpected keeps the door shut. */
export async function requireOwner(request) {
  const projectId = process.env.BLINK_PROJECT_ID?.trim()
  if (!projectId) {
    throw new HttpError(500, 'NOT_CONFIGURED', 'BLINK_PROJECT_ID is not set on the mail server.')
  }
  const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1]
  const user = token && (await verifyBlinkToken(token, projectId))
  if (!user) throw new HttpError(401, 'NOT_SIGNED_IN', 'Sign in to Minimal Mail first.')

  // Matched by ID, not by email: anyone could try to sign up with someone else's address.
  const ownerId = process.env.OWNER_USER_ID?.trim()
  if (!ownerId) {
    throw new HttpError(
      403,
      'OWNER_NOT_SET',
      `Almost there: set OWNER_USER_ID to ${user.userId} on the mail server, then redeploy.`,
      { userId: user.userId },
    )
  }
  if (user.userId !== ownerId) throw new HttpError(403, 'NOT_OWNER', 'This mailbox is private.')
  return { userId: user.userId }
}
