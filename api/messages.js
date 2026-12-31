import { getAccount } from '../lib/accounts.js'
import { HttpError, ownerRoute, parseUid, preflight } from '../lib/http.js'
import { listMessages } from '../lib/mailbox.js'

export const OPTIONS = preflight

export const GET = ownerRoute(async (request) => {
  const params = new URL(request.url).searchParams
  const limit = Number(params.get('limit') ?? 30)
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new HttpError(400, 'BAD_REQUEST', 'limit must be between 1 and 100.')
  }
  return listMessages(getAccount(params.get('account')), {
    folder: params.get('folder') ?? 'inbox',
    limit,
    before: params.has('before') ? parseUid(params.get('before')) : undefined,
    query: params.get('q')?.trim(),
  })
})
