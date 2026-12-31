import { getAccount } from '../lib/accounts.js'
import { HttpError, ownerRoute, parseUid, preflight, readJson } from '../lib/http.js'
import { readMessage, setFlags } from '../lib/mailbox.js'

export const OPTIONS = preflight

function target(request) {
  const params = new URL(request.url).searchParams
  return {
    account: getAccount(params.get('account')),
    where: { folder: params.get('folder') ?? 'inbox', uid: parseUid(params.get('uid')) },
  }
}

export const GET = ownerRoute(async (request) => {
  const { account, where } = target(request)
  return readMessage(account, where)
})

export const PATCH = ownerRoute(async (request) => {
  const { account, where } = target(request)
  const { seen, flagged } = await readJson(request)
  const valid = [seen, flagged].every((value) => value === undefined || typeof value === 'boolean')
  if (!valid || (seen === undefined && flagged === undefined)) {
    throw new HttpError(400, 'BAD_REQUEST', 'Send seen, flagged or both, as true or false.')
  }
  return setFlags(account, { ...where, seen, flagged })
})
