import { ImapFlow } from 'imapflow'
import { simpleParser } from 'mailparser'
import sanitizeHtml from 'sanitize-html'
import { HttpError } from './http.js'

const SPECIAL_USE = {
  sent: '\\Sent',
  drafts: '\\Drafts',
  trash: '\\Trash',
  spam: '\\Junk',
}
export const FOLDERS = ['inbox', ...Object.keys(SPECIAL_USE)]

export async function withImap(account, work) {
  const client = new ImapFlow({
    ...account.imap,
    auth: { user: account.imapUser, pass: account.password },
    logger: false,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  })
  // Without a listener, a dropped connection would crash the whole function.
  client.on('error', () => {})
  try {
    await client.connect()
  } catch (error) {
    client.close()
    if (error?.authenticationFailed) {
      throw new HttpError(
        502,
        'MAIL_LOGIN_FAILED',
        `${account.label} refused the sign-in. Check the address and app password on the mail server.`,
      )
    }
    throw new HttpError(502, 'MAIL_UNAVAILABLE', `Couldn't reach ${account.label}. Try again in a moment.`)
  }
  try {
    return await work(client)
  } finally {
    await client.logout().catch(() => client.close())
  }
}

export async function folderPath(client, folder) {
  if (folder === 'inbox') return 'INBOX'
  if (!Object.hasOwn(SPECIAL_USE, folder)) {
    throw new HttpError(400, 'BAD_REQUEST', `folder must be one of: ${FOLDERS.join(', ')}.`)
  }
  const match = (await client.list()).find((box) => box.specialUse === SPECIAL_USE[folder])
  if (!match) throw new HttpError(404, 'FOLDER_NOT_FOUND', `This account has no ${folder} folder.`)
  return match.path
}

async function withFolder(client, folder, options, work) {
  const lock = await client.getMailboxLock(await folderPath(client, folder), options)
  try {
    return await work()
  } finally {
    lock.release()
  }
}

const people = (list) => (list ?? []).map(({ name, address }) => ({ name: name || '', address: address || '' }))

function hasAttachment(node) {
  if (!node) return false
  return node.disposition === 'attachment' || (node.childNodes ?? []).some(hasAttachment)
}

/** Some mail, spam above all, has a broken Date header. One of those must not break the whole list. */
function isoDate(...candidates) {
  const dates = candidates.filter(Boolean).map((value) => new Date(value))
  return dates.find((date) => !Number.isNaN(date.getTime()))?.toISOString() ?? null
}

function summary(message) {
  const { envelope = {} } = message
  return {
    uid: message.uid,
    subject: envelope.subject ?? '',
    from: people(envelope.from),
    to: people(envelope.to),
    date: isoDate(envelope.date, message.internalDate),
    seen: message.flags.has('\\Seen'),
    flagged: message.flags.has('\\Flagged'),
    hasAttachments: hasAttachment(message.bodyStructure),
  }
}

/** Newest first. Pass the returned nextBefore back as `before` to get the next page. */
export function listMessages(account, { folder, limit, before, query }) {
  return withImap(account, (client) =>
    withFolder(client, folder, { readOnly: true }, async () => {
      let search = { all: true }
      if (query) search = client.capabilities.has('X-GM-EXT-1') ? { gmraw: query } : { text: query }
      const found = await client.search(search, { uid: true })
      if (!found) throw new HttpError(502, 'MAIL_UNAVAILABLE', `${account.label} couldn't list the messages.`)

      const uids = found.filter((uid) => !before || uid < before).sort((a, b) => b - a)
      const page = uids.slice(0, limit)
      const messages = []
      if (page.length) {
        const fields = { uid: true, envelope: true, flags: true, internalDate: true, bodyStructure: true }
        for await (const message of client.fetch(page, fields, { uid: true })) messages.push(summary(message))
      }
      messages.sort((a, b) => b.uid - a.uid)
      return { messages, nextBefore: uids.length > limit ? page.at(-1) : null }
    }),
  )
}

/** Email HTML is written by strangers: no scripts, forms, frames or event handlers get through. */
export function cleanHtml(html) {
  return sanitizeHtml(html, {
    allowedTags: [
      ...sanitizeHtml.defaults.allowedTags,
      'img', 'center', 'font', 'del', 'ins',
    ],
    allowedAttributes: {
      '*': ['align', 'valign', 'bgcolor', 'color', 'width', 'height', 'dir', 'lang', 'title'],
      a: ['href', 'target', 'rel'],
      img: ['src', 'alt', 'width', 'height'],
      font: ['color', 'face', 'size'],
      table: ['border', 'cellpadding', 'cellspacing', 'role'],
      td: ['colspan', 'rowspan'],
      th: ['colspan', 'rowspan'],
    },
    allowedSchemes: ['https', 'http', 'mailto', 'tel'],
    allowedSchemesByTag: { img: ['https', 'data'] },
    allowProtocolRelative: false,
    transformTags: {
      a: sanitizeHtml.simpleTransform('a', { target: '_blank', rel: 'noopener noreferrer' }),
    },
  })
}

export function readMessage(account, { folder, uid }) {
  return withImap(account, (client) =>
    withFolder(client, folder, { readOnly: true }, async () => {
      const message = await client.fetchOne(
        String(uid),
        { uid: true, envelope: true, flags: true, internalDate: true, bodyStructure: true, source: true },
        { uid: true },
      )
      if (!message) throw new HttpError(404, 'MESSAGE_NOT_FOUND', 'That message is no longer there.')
      const mail = await simpleParser(message.source)
      const files = mail.attachments.filter((file) => !file.related)
      return {
        ...summary(message),
        cc: people(message.envelope?.cc),
        replyTo: people(message.envelope?.replyTo),
        messageId: mail.messageId ?? null,
        references: [mail.references ?? []].flat(),
        text: mail.text ?? '',
        html: mail.html ? cleanHtml(mail.html) : null,
        attachments: files.map((file) => ({
          filename: file.filename ?? 'attachment',
          contentType: file.contentType,
          size: file.size,
        })),
      }
    }),
  )
}

export function setFlags(account, { folder, uid, seen, flagged }) {
  return withImap(account, (client) =>
    withFolder(client, folder, {}, async () => {
      const range = String(uid)
      if (!(await client.fetchOne(range, { uid: true }, { uid: true }))) {
        throw new HttpError(404, 'MESSAGE_NOT_FOUND', 'That message is no longer there.')
      }
      for (const [flag, on] of [['\\Seen', seen], ['\\Flagged', flagged]]) {
        if (on === undefined) continue
        const done = on
          ? await client.messageFlagsAdd(range, [flag], { uid: true })
          : await client.messageFlagsRemove(range, [flag], { uid: true })
        if (!done) throw new HttpError(502, 'MAIL_UNAVAILABLE', `${account.label} didn't save the change.`)
      }
      return { uid, seen, flagged }
    }),
  )
}
