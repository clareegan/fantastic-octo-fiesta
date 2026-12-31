# Message for Blink

Copy everything below the line into Minimal Mail's chat in Blink.

---

Connect this app to my private mail API. Its address is in `import.meta.env.VITE_MAIL_API_BASE_URL`. Only I use this app.

**Remove** the calls to `/auth/google/start`, `/auth/microsoft/start` and `/auth/icloud/start`. Those endpoints don't exist. The Gmail and iCloud accounts are set up on the server, so the app must never ask for a mail password. In the Add account dialog, show the accounts from `GET /api/accounts` as connected, and Outlook as "Coming later".

**Every request** needs the header `Authorization: Bearer <token>`, with the token from `await blink.auth.getValidToken()`. Don't call the API before I'm signed in. Call it from the browser only, never while prerendering.

**Endpoints**
- `GET /api/accounts` returns `{ accounts: [{ id, label, email }] }`
- `GET /api/messages?account=gmail&folder=inbox&limit=30&before=&q=` returns `{ messages: [{ uid, subject, from, to, date, seen, flagged, hasAttachments }], nextBefore }`. `from` and `to` are lists of `{ name, address }`. `date` can be null. `folder` is inbox, sent, drafts, trash or spam. Leave out `before` and `q` when they're empty. For "Load more", pass `nextBefore` as `before`; null means there is no more.
- `GET /api/message?account=&folder=&uid=` returns the same fields plus `{ cc, replyTo, messageId, references, text, html, attachments: [{ filename, contentType, size }] }`. `html` can be null, then show `text`.
- `PATCH /api/message?account=&folder=&uid=` with JSON `{ "seen": true }` or `{ "flagged": true }`. Mark a message as seen when I open it.
- `POST /api/send` with JSON `{ account, to: ["a@b.com"], cc: [], bcc: [], subject, text, inReplyTo, references }`. Addresses are plain, without names. For a reply, set `inReplyTo` to the original `messageId`, and `references` to the original `references` plus its `messageId`.

A `uid` is only unique within one account and folder, so use all three as the key.

**Security:** show `html` only inside `<iframe sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={html}>`. Never use `dangerouslySetInnerHTML` for it, and never add `allow-scripts` or `allow-same-origin`. Don't save mail in the Blink database.

**Errors** look like `{ error: { code, message } }`. Show `message` as it is. For the code `OWNER_NOT_SET`, show it on a full page with a button that copies `error.userId`. Never retry `POST /api/send` automatically, because that could send a message twice.

**Screens:** let me switch between accounts and folders, search, load more, read a message, star it, reply, and write a new message with a choice of the account it's sent from. Keep the current design and my saved drafts. Attachments are names only for now.
