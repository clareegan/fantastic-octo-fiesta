import { listAccounts } from '../lib/accounts.js'
import { ownerRoute, preflight } from '../lib/http.js'

export const OPTIONS = preflight

export const GET = ownerRoute(async () => ({
  accounts: listAccounts().map(({ id, label, email }) => ({ id, label, email })),
}))
