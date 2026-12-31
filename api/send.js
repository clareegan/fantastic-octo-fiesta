import { getAccount } from '../lib/accounts.js'
import { ownerRoute, preflight, readJson } from '../lib/http.js'
import { parseDraft, sendMessage } from '../lib/send.js'

export const OPTIONS = preflight

export const POST = ownerRoute(async (request) => {
  const body = await readJson(request)
  return sendMessage(getAccount(body.account), parseDraft(body))
})
