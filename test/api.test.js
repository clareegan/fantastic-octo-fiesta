import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import * as accountsRoute from '../api/accounts.js'
import * as messageRoute from '../api/message.js'
import * as messagesRoute from '../api/messages.js'
import * as sendRoute from '../api/send.js'
import { listAccounts } from '../lib/accounts.js'
import { cleanHtml } from '../lib/mailbox.js'
import { parseDraft } from '../lib/send.js'

const APP = 'https://mail.example.com'
let blink

beforeEach(() => {
  blink = { valid: true, projectId: 'proj', userId: 'owner' }
  globalThis.fetch = async () => Response.json(blink)
  Object.assign(process.env, {
    BLINK_PROJECT_ID: 'proj',
    OWNER_USER_ID: 'owner',
    ALLOWED_ORIGINS: `${APP}/`,
    GMAIL_EMAIL: 'me@gmail.com',
    GMAIL_APP_PASSWORD: 'aaaa bbbb cccc dddd',
    ICLOUD_EMAIL: 'me@icloud.com',
    ICLOUD_APP_PASSWORD: 'aaaa-bbbb-cccc-dddd',
  })
})

function call(handler, path = '/api/accounts', { token = 'token', origin = APP, ...init } = {}) {
  const headers = { origin }
  if (token) headers.authorization = `Bearer ${token}`
  return handler(new Request(`https://api.example.com${path}`, { headers, ...init }))
}

test('the owner gets in, and no password is in the answer', async () => {
  const response = await call(accountsRoute.GET)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), {
    accounts: [
      { id: 'gmail', label: 'Gmail', email: 'me@gmail.com' },
      { id: 'icloud', label: 'iCloud', email: 'me@icloud.com' },
    ],
  })
})

test('every route refuses a visitor and anyone but the owner', async () => {
  const routes = [accountsRoute.GET, messagesRoute.GET, messageRoute.GET, messageRoute.PATCH, sendRoute.POST]
  for (const route of routes) {
    assert.equal((await call(route, '/api/x', { token: null })).status, 401)
  }
  blink.userId = 'someone-else'
  for (const route of routes) assert.equal((await call(route)).status, 403)
})

test('refuses bad tokens, other projects and tokens without a person', async () => {
  for (const answer of [
    { valid: false },
    { valid: true, projectId: 'other', userId: 'owner' },
    { valid: true, projectId: 'proj' },
    null,
  ]) {
    blink = answer
    assert.equal((await call(accountsRoute.GET)).status, 401)
  }
})

test('stays shut when settings are missing or Blink is down', async () => {
  delete process.env.OWNER_USER_ID
  const response = await call(accountsRoute.GET)
  assert.equal(response.status, 403)
  assert.equal((await response.json()).error.userId, 'owner')

  delete process.env.BLINK_PROJECT_ID
  assert.equal((await call(accountsRoute.GET)).status, 500)

  process.env.BLINK_PROJECT_ID = 'proj'
  globalThis.fetch = async () => { throw new Error('down') }
  assert.equal((await call(accountsRoute.GET)).status, 503)
})

test('only the app address gets CORS access', async () => {
  const allow = 'access-control-allow-origin'
  assert.equal((await call(accountsRoute.OPTIONS)).headers.get(allow), APP)
  assert.equal((await call(accountsRoute.GET, undefined, { token: null })).headers.get(allow), APP)
  assert.equal((await call(accountsRoute.OPTIONS, undefined, { origin: 'https://evil.example' })).headers.get(allow), null)
})

test('checks what it is asked for', async () => {
  for (const query of ['limit=0', 'limit=1000', 'before=abc', 'before=1:*']) {
    assert.equal((await call(messagesRoute.GET, `/api/messages?account=gmail&${query}`)).status, 400)
  }
  assert.equal((await call(messagesRoute.GET, '/api/messages?account=nope')).status, 404)
  assert.equal((await call(messageRoute.GET, '/api/message?account=gmail&uid=1:*')).status, 400)
  const patch = { method: 'PATCH', body: '{"seen":"yes"}' }
  assert.equal((await call(messageRoute.PATCH, '/api/message?account=gmail&uid=1', patch)).status, 400)
})

test('reads the account settings the way the providers want them', () => {
  const [gmail, icloud] = listAccounts()
  assert.equal(gmail.password, 'aaaabbbbccccdddd')
  assert.equal(icloud.password, 'aaaa-bbbb-cccc-dddd')
  assert.equal(icloud.imapUser, 'me')
  assert.equal(listAccounts({ GMAIL_EMAIL: 'me@gmail.com' }).length, 0)
})

test('drafts need plain recipients', () => {
  assert.throws(() => parseDraft({ subject: 'Hi' }), /recipient/)
  assert.throws(() => parseDraft({ to: ['a@b.com, c@d.com'] }), /plain/)
  assert.throws(() => parseDraft({ to: 'a@b.com\r\nBcc: c@d.com' }), /plain/)
  assert.throws(() => parseDraft({ to: Array(51).fill('a@b.com') }), /50/)
  assert.deepEqual(parseDraft({ to: 'a@b.com', text: 'Hi' }).to, ['a@b.com'])
})

test('email HTML loses everything that can run', () => {
  const html = cleanHtml(
    '<p onclick="x()">Hi</p><script>x()</script><iframe src="https://e.vil"></iframe>' +
      '<img src="https://a.b/c.png" onerror="x()"><a href="javascript:x()">a</a><form action="https://e.vil"><input></form>',
  )
  assert.match(html, /<p>Hi<\/p>/)
  assert.match(html, /<img src="https:\/\/a\.b\/c\.png"/)
  assert.doesNotMatch(html, /script|iframe|onclick|onerror|form|input/i)
})
