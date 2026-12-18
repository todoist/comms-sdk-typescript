# Comms SDK TypeScript

The official TypeScript SDK for the Comms REST API.

## Installation

```bash
npm install @todoist/comms-sdk
```

In a browser, use it through a bundler such as rspack, Vite or esbuild: the package's `browser` field leaves undici out of the bundle, and requests go through the browser's `fetch`.

Versions up to 4.x were published as `@doist/comms-sdk`.

## Usage

```typescript
import { CommsApi } from '@todoist/comms-sdk'

const api = new CommsApi('YOUR_API_TOKEN')

api.users
    .getSessionUser()
    .then((user) => console.log(user))
    .catch((error) => console.log(error))
```

By default the SDK targets production at `https://comms.todoist.com`.
Pass a `baseUrl` option to point at a different deployment — staging
lives at `https://comms.staging.todoist.com`:

```typescript
const api = new CommsApi('YOUR_API_TOKEN', {
    baseUrl: 'https://comms.staging.todoist.com',
})
```

### Creating entities

Channel / thread / comment / conversation / message / group IDs are
opaque base58-encoded UUIDv7 strings; `workspaceId` and `userId` are
numeric.

Creation endpoints (`createChannel`, `createThread`, `createComment`,
`getOrCreateConversation`, `createMessage`, `createGroup`) accept an
optional `id`. **A caller-supplied `id` must be a base58-encoded
UUIDv7** — anything else fails fast with a `UuidV7Error` before the
request leaves the SDK. Either mint your own with `generateId()` (handy
for optimistic UI — the ID survives the round-trip unchanged) or omit
`id` and let the SDK mint one:

```typescript
import { CommsApi, generateId } from '@todoist/comms-sdk'

const api = new CommsApi('YOUR_API_TOKEN')

// Option 1: let the SDK mint an ID
const channel = await api.channels.createChannel({
    workspaceId: 1,
    name: 'Engineering',
})

// Option 2: mint the ID yourself (must be a base58 UUIDv7 from generateId)
const id = generateId()
const sameChannel = await api.channels.createChannel({
    workspaceId: 1,
    name: 'Engineering',
    id,
})
```

`comments.createComment`, `threads.closeThread`, and `threads.reopenThread`
accept an optional `clientRequestId`, the ID of the comment being answered.
The SDK sends it as `client_request_id`. Only replies sent by Comms' agent
service honour this value; other callers' values are ignored.

### Broadcast group markers

Use the string constants `EVERYONE` / `EVERYONE_IN_THREAD` when
populating `groups[]` / `directGroupMentions[]` directly, or pass
`notifyAudience` to `createComment` / `closeThread` / `reopenThread`
and let the SDK encode it for you:

```typescript
await api.comments.createComment({
    threadId,
    content: 'Heads up everyone',
    notifyAudience: 'channel', // encoded as EVERYONE
})
```

### OAuth 2.0

```typescript
import { getAuthorizationUrl, getAuthToken, CommsApi } from '@todoist/comms-sdk'

const authUrl = getAuthorizationUrl(
    'your-client-id',
    ['user:read', 'comms:channels:read'],
    'state-parameter',
    'https://yourapp.com/callback',
)

const tokenResponse = await getAuthToken({
    clientId: 'your-client-id',
    clientSecret: 'your-client-secret',
    code: 'authorization-code',
    redirectUri: 'https://yourapp.com/callback',
})

const api = new CommsApi(tokenResponse.accessToken)
const user = await api.users.getSessionUser()
```

Access tokens expire (see `tokenResponse.expiresIn`). When they do, use the
`refreshToken` from the original exchange to obtain a new one without sending
the user back through the authorization flow:

```typescript
import { refreshAuthToken } from '@todoist/comms-sdk'

const refreshed = await refreshAuthToken({
    clientId: 'your-client-id',
    clientSecret: 'your-client-secret',
    refreshToken: tokenResponse.refreshToken,
})

// The server may rotate the refresh token — persist refreshed.refreshToken
// when present, otherwise keep using the previous one.
const api = new CommsApi(refreshed.accessToken)
```

### REST hooks

REST hooks require a Todoist OAuth access token with Todoist Comms audience. Subscribe
with an HTTPS target URL up to 150 characters and one of the exported
`HOOK_EVENTS`; the backend will POST webhook payloads to that URL when
matching events happen:

```typescript
import { CommsApi, HOOK_EVENTS } from '@todoist/comms-sdk'

const api = new CommsApi('TODOIST_OAUTH_ACCESS_TOKEN')

const subscription = await api.hooks.subscribe({
    targetUrl: 'https://example.com/comms-hook',
    event: 'thread_added',
    workspaceId: 1,
})

console.log(subscription.id, HOOK_EVENTS)

await api.hooks.unsubscribe({
    targetUrl: 'https://example.com/comms-hook',
})
```

### Drafts

`api.drafts` reads and writes the current user's unsent drafts: new threads
(`thread`), thread replies (`comment`) and conversation messages (`message`).
Drafts are private to their author, and saving one notifies nobody. A draft
has no id: its `kind` and target (`threadId` or `conversationId`) address it,
one per target. The Comms apps edit the same drafts, so:

- Send only the fields you mean to change. A default such as `[]` erases what
  another app saved.
- Every write sends `baseVersion`: `0` to create, or the `version` you last
  read. A create over a live draft, or a write based on an old version, fails
  with a 409 and writes nothing. When acting for the user, this means their
  own draft is never replaced.

```typescript
import { CommsApi, getDraftConflict } from '@todoist/comms-sdk'

const api = new CommsApi('YOUR_API_TOKEN')

try {
    const draft = await api.drafts.updateDraft({
        workspaceId: 1,
        kind: 'comment',
        threadId: 'CQ7yksHFbYFrSPVTaHVCt',
        baseVersion: 0,
        content: 'Sounds good, I will look at it tomorrow.',
    })
    // An empty write discards the draft: `draft.deleted` is then true, and
    // `draft.version` is the tombstone's version, the next `baseVersion`.
} catch (error) {
    const conflict = getDraftConflict(error)
    if (conflict === null) throw error
    // The user already has a draft on this thread (conflict.version), or it
    // was posted or discarded (conflict.deleted). Nothing was written.
}
```

To post a draft, pass its `version` as `draftVersion` to `createThread`,
`createComment` or `createMessage`. The post discards the draft in the same
transaction, if it is still at that version. Post a new-thread draft with its
`threadId` as the thread's `id`. `api.drafts.removeDraft({ workspaceId, kind,
threadId, baseVersion })` discards a draft without posting it.

### Short-lived processes (CLIs, scripts)

On Node, the SDK keeps a connection pool alive across requests so HTTP/2
multiplexing and TLS reuse actually work. Long-running processes don't
need to think about it. **Short-lived processes should `await api.close()`
before exit**, otherwise Node's event loop waits ~4 seconds for idle
sockets to time out:

```typescript
const api = new CommsApi('YOUR_API_TOKEN')
try {
    await api.users.getSessionUser()
} finally {
    await api.close()
}
```

`api.close()` drains the process-global pool, so it also covers code
paths that only use the standalone OAuth helpers (`getAuthToken`,
`refreshAuthToken`, `revokeAuthToken`, `registerClient`). Those flows can also import
`closeDefaultDispatcher` directly.

## Development

- `npm install`
- `npm test` — Vitest
- `npm run type-check` — TypeScript
- `npm run check` — oxlint + oxfmt
- `npm run build` — emit CJS + ESM + d.ts

## Releases

The package follows semantic versioning; releases publish to npm via the
GitHub workflow.

## Feedback

Open issues at https://github.com/todoist/comms-sdk-typescript.
