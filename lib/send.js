import nodemailer from 'nodemailer'
import MailComposer from 'nodemailer/lib/mail-composer'
import { HttpError } from './http.js'
import { folderPath, withImap } from './mailbox.js'

const ADDRESS = /^[^\s@<>,;:"]+@[^\s@<>,;:"]+$/
const MAX_RECIPIENTS = 50

function addresses(value, field) {
  const list = value === undefined ? [] : [value].flat()
  for (const address of list) {
    if (typeof address !== 'string' || !ADDRESS.test(address)) {
      throw new HttpError(400, 'BAD_REQUEST', `${field} must contain plain email addresses.`)
    }
  }
  return list
}

function string(value, field) {
  if (value !== undefined && typeof value !== 'string') {
    throw new HttpError(400, 'BAD_REQUEST', `${field} must be text.`)
  }
  return value ?? ''
}

export function parseDraft(body) {
  const draft = {
    to: addresses(body.to, 'to'),
    cc: addresses(body.cc, 'cc'),
    bcc: addresses(body.bcc, 'bcc'),
    subject: string(body.subject, 'subject'),
    text: string(body.text, 'text'),
    inReplyTo: string(body.inReplyTo, 'inReplyTo') || undefined,
    references: [body.references ?? []].flat().map((id) => string(id, 'references')),
  }
  const count = draft.to.length + draft.cc.length + draft.bcc.length
  if (!count) throw new HttpError(400, 'BAD_REQUEST', 'Add at least one recipient.')
  if (count > MAX_RECIPIENTS) {
    throw new HttpError(400, 'BAD_REQUEST', `Send to ${MAX_RECIPIENTS} people at most.`)
  }
  return draft
}

async function saveToSent(account, raw) {
  await withImap(account, async (client) => {
    await client.append(await folderPath(client, 'sent'), raw, ['\\Seen'])
  })
}

export async function sendMessage(account, draft) {
  const raw = await new MailComposer({ ...draft, from: account.email }).compile().build()
  const transport = nodemailer.createTransport({
    ...account.smtp,
    auth: { user: account.email, pass: account.password },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  })
  let info
  try {
    info = await transport.sendMail({
      envelope: { from: account.email, to: [...draft.to, ...draft.cc, ...draft.bcc] },
      raw,
    })
  } catch (error) {
    if (error?.code === 'EAUTH') {
      throw new HttpError(
        502,
        'MAIL_LOGIN_FAILED',
        `${account.label} refused the sign-in. Check the address and app password on the mail server.`,
      )
    }
    // A timeout can happen after the server took the message, so don't claim it wasn't sent.
    throw new HttpError(
      502,
      'SEND_FAILED',
      `${account.label} didn't confirm the message. Check your Sent folder before you try again.`,
    )
  } finally {
    transport.close()
  }

  let savedToSent = true
  if (!account.savesSentMail) {
    // The mail is already out: failing here must not make the app offer to send it twice.
    savedToSent = await saveToSent(account, raw).then(() => true, () => false)
  }
  return { sent: true, savedToSent, rejected: info.rejected ?? [] }
}
