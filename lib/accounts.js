import { HttpError } from './http.js'

function gmail(env) {
  return {
    id: 'gmail',
    label: 'Gmail',
    email: env.GMAIL_EMAIL?.trim(),
    // Google shows the app password in groups of four; the spaces aren't part of it.
    password: env.GMAIL_APP_PASSWORD?.replace(/\s+/g, ''),
    imapUser: env.GMAIL_EMAIL?.trim(),
    imap: { host: 'imap.gmail.com', port: 993, secure: true },
    smtp: { host: 'smtp.gmail.com', port: 465, secure: true },
    savesSentMail: true,
  }
}

function icloud(env) {
  const email = env.ICLOUD_EMAIL?.trim()
  // Apple expects the part before the @ for its own addresses.
  const imapUser = email?.replace(/@(icloud|me|mac)\.com$/i, '')
  return {
    id: 'icloud',
    label: 'iCloud',
    email,
    password: env.ICLOUD_APP_PASSWORD?.trim(),
    imapUser: env.ICLOUD_IMAP_USER?.trim() || imapUser,
    imap: { host: 'imap.mail.me.com', port: 993, secure: true },
    smtp: { host: 'smtp.mail.me.com', port: 587, secure: false, requireTLS: true },
    savesSentMail: false,
  }
}

export function listAccounts(env = process.env) {
  return [gmail(env), icloud(env)].filter((account) => account.email && account.password)
}

export function getAccount(id) {
  const account = listAccounts().find((a) => a.id === id)
  if (!account) throw new HttpError(404, 'ACCOUNT_NOT_FOUND', 'That mail account is not set up.')
  return account
}
