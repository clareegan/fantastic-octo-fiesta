# Minimal Mail API

A small private server that lets Minimal Mail read and send Gmail and iCloud mail.
It runs on Vercel and answers one person only.

## Set it up

### 1. Make the app passwords

Both need two-step verification on the account.

- **Gmail:** https://myaccount.google.com/apppasswords
- **iCloud:** https://account.apple.com, then Sign-In and Security, then App-Specific Passwords

An app password opens the whole mailbox. Put it in Vercel and nowhere else. You can
revoke it on the same page at any time.

### 2. Put the server on Vercel

Import this repository at https://vercel.com/new and add these environment variables
before you deploy:

| Name | Value |
|---|---|
| `BLINK_PROJECT_ID` | The last part of your `blink.new/project/...` address |
| `ALLOWED_ORIGINS` | Minimal Mail's own web address, such as `https://example.com`. Separate several with commas |
| `GMAIL_EMAIL`, `GMAIL_APP_PASSWORD` | Your Gmail address and its app password |
| `ICLOUD_EMAIL`, `ICLOUD_APP_PASSWORD` | Your iCloud Mail address and its app password |

Leave an account's two variables out to go without it.

### 3. Connect the app

In Minimal Mail, set `VITE_MAIL_API_BASE_URL` to the Vercel address, such as
`https://your-project.vercel.app`, and send Blink the message in
[BLINK_PROMPT.md](BLINK_PROMPT.md). Then publish the app again.

### 4. Lock it to you

Sign in to Minimal Mail. It shows your user ID and asks you to set `OWNER_USER_ID`.
Add that variable in Vercel and redeploy. Until then the server gives mail to nobody.

## API

Every request needs `Authorization: Bearer <Blink access token>`. `account` is `gmail` or
`icloud`. `folder` is `inbox` (the default), `sent`, `drafts`, `trash` or `spam`.

| Request | What it does |
|---|---|
| `GET /api/accounts` | The accounts that are set up |
| `GET /api/messages?account=&folder=&limit=&before=&q=` | Messages, newest first. Pass `nextBefore` as `before` for the next page. `q` searches |
| `GET /api/message?account=&folder=&uid=` | One message with `text`, cleaned `html` and the names of its attachments |
| `PATCH /api/message?account=&folder=&uid=` | Body: `{ "seen": true, "flagged": false }`, either or both |
| `POST /api/send` | Body: `{ account, to, cc, bcc, subject, text, inReplyTo, references }` |

Errors look like `{ "error": { "code": "...", "message": "..." } }`, and the message is
written to be shown.

It can't delete or move mail, download attachments, or send them.

## Work on it

```bash
npm install
npm test
```
