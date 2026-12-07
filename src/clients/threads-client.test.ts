import { http, HttpResponse } from 'msw'
import { describe, expect, expectTypeOf, it } from 'vitest'
import { CommsApi } from '../comms-api'
import { captureRequest } from '../testUtils/msw-handlers'
import { server } from '../testUtils/msw-setup'
import {
    TEST_API_BASE_URL as BASE,
    TEST_API_TOKEN,
    TEST_CHANNEL_ID,
    TEST_THREAD_ID,
    TEST_COMMENT_ID,
} from '../testUtils/test-defaults'
import { EVERYONE, EVERYONE_IN_THREAD } from '../types/enums'
import { UuidV7Error } from '../utils/uuidv7'

const THREAD_RESPONSE = {
    id: '7YpL3oZ4kZ9vP7Q1tR2sX3z',
    title: 'Release notes',
    content: 'See attached',
    creator: 1,
    channel_id: TEST_CHANNEL_ID,
    workspace_id: 1,
    comment_count: 0,
    last_updated_ts: 1609459200,
    pinned: false,
    posted_ts: 1609459200,
    snippet: 'See attached',
    snippet_creator: 1,
    is_archived: false,
}

// Pins the wire shape of `threads-client`. The PR that dropped the
// `newer_than_ts` / `older_than_ts` aliases also tightened how `params`
// is built — this test catches both a casing regression and any
// accidental forwarding of unknown keys.

describe('ThreadsClient — wire serialization', () => {
    it('getThreads sends workspace_id / channel_id / newer_than_ts / older_than_ts on the URL', async () => {
        const capturedUrls: URL[] = []
        server.use(
            http.get(`${BASE}/threads/get`, ({ request }) => {
                capturedUrls.push(new URL(request.url))
                return HttpResponse.json([])
            }),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        await api.threads.getThreads({
            workspaceId: 1,
            channelId: TEST_CHANNEL_ID,
            archived: false,
            newerThan: new Date('2026-01-01T00:00:00Z'),
            olderThan: new Date('2026-02-01T00:00:00Z'),
            limit: 50,
        })

        expect(capturedUrls).toHaveLength(1)
        const params = (capturedUrls[0] as URL).searchParams
        expect(params.get('workspace_id')).toBe('1')
        expect(params.get('channel_id')).toBe(TEST_CHANNEL_ID)
        expect(params.get('archived')).toBe('false')
        expect(params.get('newer_than_ts')).toBe(
            String(Math.floor(new Date('2026-01-01T00:00:00Z').getTime() / 1000)),
        )
        expect(params.get('older_than_ts')).toBe(
            String(Math.floor(new Date('2026-02-01T00:00:00Z').getTime() / 1000)),
        )
        expect(params.get('limit')).toBe('50')
    })

    it('getThreads ignores legacy snake_case keys passed at runtime', async () => {
        const capturedUrls: URL[] = []
        server.use(
            http.get(`${BASE}/threads/get`, ({ request }) => {
                capturedUrls.push(new URL(request.url))
                return HttpResponse.json([])
            }),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        await api.threads.getThreads({
            workspaceId: 1,
            // biome-ignore lint/suspicious/noExplicitAny: legacy-shape forced through `any`
            ...({ newer_than_ts: 999, older_than_ts: 888 } as any),
        })

        const params = (capturedUrls[0] as URL).searchParams
        expect(params.get('newer_than_ts')).toBeNull()
        expect(params.get('older_than_ts')).toBeNull()
    })

    it('createThread rejects channelId that is not base58 UUIDv7 before posting', () => {
        let handlerCalled = false
        server.use(
            http.post(`${BASE}/threads/add`, () => {
                handlerCalled = true
                return HttpResponse.json(THREAD_RESPONSE)
            }),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        expect(() =>
            api.threads.createThread({
                channelId: '019f47ab-523b-7370-b509-fec2446dc999',
                title: 'Release notes',
                content: 'See attached',
            }),
        ).toThrow(UuidV7Error)
        expect(handlerCalled).toBe(false)
    })

    it('createThread sends attachments as a snake_cased array in the POST body', async () => {
        let body: Record<string, unknown> | undefined
        server.use(
            http.post(`${BASE}/threads/add`, async ({ request }) => {
                body = (await request.json()) as Record<string, unknown>
                return HttpResponse.json(THREAD_RESPONSE)
            }),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        await api.threads.createThread({
            channelId: TEST_CHANNEL_ID,
            title: 'Release notes',
            content: 'See attached',
            attachments: [
                {
                    attachmentId: 'abc123',
                    urlType: 'file',
                    fileName: 'spec.pdf',
                    fileSize: 12345,
                    underlyingType: 'application/pdf',
                    uploadState: 'uploaded',
                    url: 'https://files.comms.todoist.com/abc/spec.pdf',
                },
            ],
        })

        expect(body?.channel_id).toBe(TEST_CHANNEL_ID)
        expect(body?.content).toBe('See attached')
        expect(body?.attachments).toEqual([
            {
                attachment_id: 'abc123',
                url_type: 'file',
                file_name: 'spec.pdf',
                file_size: 12345,
                underlying_type: 'application/pdf',
                upload_state: 'uploaded',
                url: 'https://files.comms.todoist.com/abc/spec.pdf',
            },
        ])
    })

    it('createThread sends draftVersion so the post discards the draft', async () => {
        const sent = captureRequest(`${BASE}/threads/add`, THREAD_RESPONSE)

        await new CommsApi(TEST_API_TOKEN).threads.createThread({
            id: TEST_THREAD_ID,
            channelId: TEST_CHANNEL_ID,
            title: 'Plan',
            content: 'Draft body',
            draftVersion: 4,
        })

        expect(sent.body).toMatchObject({ id: TEST_THREAD_ID, draft_version: 4 })
    })

    it('createThread translates notifyAudience: channel into the EVERYONE marker', async () => {
        let body: Record<string, unknown> | undefined
        server.use(
            http.post(`${BASE}/threads/add`, async ({ request }) => {
                body = (await request.json()) as Record<string, unknown>
                return HttpResponse.json(THREAD_RESPONSE)
            }),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        await api.threads.createThread({
            channelId: TEST_CHANNEL_ID,
            title: 'Release notes',
            content: 'Everyone should see this',
            notifyAudience: 'channel',
        })

        expect(body?.groups).toEqual([EVERYONE])
        expect(body).not.toHaveProperty('notify_audience')
        expect(body).not.toHaveProperty('notifyAudience')
    })

    it('createThread appends the EVERYONE marker alongside existing groups', async () => {
        let body: Record<string, unknown> | undefined
        server.use(
            http.post(`${BASE}/threads/add`, async ({ request }) => {
                body = (await request.json()) as Record<string, unknown>
                return HttpResponse.json(THREAD_RESPONSE)
            }),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        await api.threads.createThread({
            channelId: TEST_CHANNEL_ID,
            title: 'Release notes',
            content: 'Everyone plus a group',
            groups: ['7YpL3oZ4kZ9vP7Q1tR2sX99'],
            notifyAudience: 'channel',
        })

        expect(body?.groups).toEqual(['7YpL3oZ4kZ9vP7Q1tR2sX99', EVERYONE])
    })

    it('createThread translates notifyAudience: thread into the EVERYONE_IN_THREAD marker', async () => {
        let body: Record<string, unknown> | undefined
        server.use(
            http.post(`${BASE}/threads/add`, async ({ request }) => {
                body = (await request.json()) as Record<string, unknown>
                return HttpResponse.json(THREAD_RESPONSE)
            }),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        await api.threads.createThread({
            channelId: TEST_CHANNEL_ID,
            title: 'Release notes',
            content: 'Interacted only',
            notifyAudience: 'thread',
        })

        expect(body?.groups).toEqual([EVERYONE_IN_THREAD])
        expect(body).not.toHaveProperty('notify_audience')
        expect(body).not.toHaveProperty('notifyAudience')
    })

    it('createThread rejects a raw broadcast marker passed in groups', () => {
        const api = new CommsApi(TEST_API_TOKEN)
        expect(() =>
            api.threads.createThread({
                channelId: TEST_CHANNEL_ID,
                title: 'Release notes',
                content: 'Bad marker',
                groups: [EVERYONE],
            }),
        ).toThrow(/`groups` contains EVERYONE/)
    })

    it.each(['closeThread', 'reopenThread'] as const)(
        '%s rejects id that is not base58 UUIDv7 before posting',
        (method) => {
            let handlerCalled = false
            server.use(
                http.post(`${BASE}/comments/add`, () => {
                    handlerCalled = true
                    return HttpResponse.json({})
                }),
            )

            const api = new CommsApi(TEST_API_TOKEN)
            expect(() =>
                api.threads[method]({
                    id: '019f47ab-523b-7370-b509-fec2446dc999',
                    content: 'hello',
                }),
            ).toThrow(/invalid id/)
            expect(handlerCalled).toBe(false)
        },
    )

    it('updateThread sends silent so a rename posts no "changed the title" comment', async () => {
        let body: Record<string, unknown> | undefined
        server.use(
            http.post(`${BASE}/threads/update`, async ({ request }) => {
                body = (await request.json()) as Record<string, unknown>
                return HttpResponse.json({ ...THREAD_RESPONSE, title: 'Renamed' })
            }),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        await api.threads.updateThread({
            id: '7YpL3oZ4kZ9vP7Q1tR2sX3z',
            title: 'Renamed',
            silent: true,
        })

        expect(body).toEqual({ id: '7YpL3oZ4kZ9vP7Q1tR2sX3z', title: 'Renamed', silent: true })
    })

    it.each([
        ['pinThread', 'pin'],
        ['unpinThread', 'unpin'],
    ] as const)('%s POSTs the thread id', async (method, suffix) => {
        let body: unknown
        server.use(
            http.post(`${BASE}/threads/${suffix}`, async ({ request }) => {
                body = await request.json()
                return HttpResponse.json({ status: 'ok', thread: THREAD_RESPONSE })
            }),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        await api.threads[method]('7YpL3oZ4kZ9vP7Q1tR2sX3z')

        expect(body).toEqual({ id: '7YpL3oZ4kZ9vP7Q1tR2sX3z' })
    })

    it.each([
        ['markRead', 'mark_read'],
        ['markUnread', 'mark_unread'],
        ['markUnreadForOthers', 'mark_unread_for_others'],
    ] as const)(
        '%s sends the thread id as thread_id (not id) plus obj_index',
        async (method, suffix) => {
            const sent = captureRequest(`${BASE}/threads/${suffix}`, { status: 'ok' })

            await new CommsApi(TEST_API_TOKEN).threads[method]({
                id: '7YpL3oZ4kZ9vP7Q1tR2sX3z',
                objIndex: -1,
            })

            // The threads endpoints require `thread_id`; sending `id` is rejected
            // with a 400 ("Argument `thread_id` is required").
            expect(sent).toEqual({
                method: 'POST',
                body: { thread_id: '7YpL3oZ4kZ9vP7Q1tR2sX3z', obj_index: -1 },
            })
        },
    )
})

describe('ThreadsClient — pins on the last comment', () => {
    it('getThread keeps who pinned its last comment and when', async () => {
        server.use(
            http.get(`${BASE}/threads/getone`, () =>
                HttpResponse.json({
                    ...THREAD_RESPONSE,
                    last_comment: {
                        id: '7YpL3oZ4kZ9vP7Q1tR2sX41',
                        content: 'Pinned',
                        creator: 1,
                        creator_name: 'Ana',
                        thread_id: THREAD_RESPONSE.id,
                        channel_id: TEST_CHANNEL_ID,
                        posted_ts: 1_609_459_200,
                        obj_index: 1,
                        deleted: false,
                        version: 1,
                        workspace_id: 1,
                        pinned_ts: 1_700_000_000,
                        pinned_by: 2,
                    },
                }),
            ),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        const thread = await api.threads.getThread(THREAD_RESPONSE.id)

        expect(thread.lastComment?.pinnedDate).toEqual(new Date('2023-11-14T22:13:20Z'))
        expect(thread.lastComment?.pinnedBy).toBe(2)
    })
})

describe('ThreadsClient — reactions', () => {
    it('getThread returns the user IDs that reacted with each emoji', async () => {
        server.use(
            http.get(`${BASE}/threads/getone`, () =>
                HttpResponse.json({ ...THREAD_RESPONSE, reactions: { '👍': [1, 2], '1️⃣': [3] } }),
            ),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        const thread = await api.threads.getThread(THREAD_RESPONSE.id)

        expect(thread.reactions).toEqual({ '👍': [1, 2], '1️⃣': [3] })
        expectTypeOf(thread.reactions).toEqualTypeOf<Record<string, number[]> | null | undefined>()
    })

    it('keeps each emoji exactly as the API sends it, on the thread and its last comment', async () => {
        // Camel-casing a key lowercases its first letter, which turns the circled M emoji
        // into a different character that the API does not accept back.
        const reactions = { 'Ⓜ️': [1], '👍🏽': [2], '1️⃣': [3] }
        server.use(
            http.get(`${BASE}/threads/getone`, () =>
                HttpResponse.json({
                    ...THREAD_RESPONSE,
                    reactions,
                    last_comment: {
                        id: TEST_COMMENT_ID,
                        content: 'Agreed',
                        creator: 1,
                        creator_name: 'Ana',
                        thread_id: THREAD_RESPONSE.id,
                        channel_id: TEST_CHANNEL_ID,
                        posted_ts: 1_609_459_200,
                        obj_index: 1,
                        deleted: false,
                        version: 1,
                        workspace_id: 1,
                        reactions,
                    },
                }),
            ),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        const thread = await api.threads.getThread(THREAD_RESPONSE.id)

        expect(thread.reactions).toEqual({ 'Ⓜ️': [1], '👍🏽': [2], '1️⃣': [3] })
        expect(thread.lastComment?.reactions).toEqual({ 'Ⓜ️': [1], '👍🏽': [2], '1️⃣': [3] })
    })
})

describe('ThreadsClient — routes the server takes only as POST', () => {
    const THREAD_ID = THREAD_RESPONSE.id
    const cases: [string, string, (api: CommsApi) => Promise<unknown>, object][] = [
        ['saveThread', 'save', (api) => api.threads.saveThread(THREAD_ID), { id: THREAD_ID }],
        ['unsaveThread', 'unsave', (api) => api.threads.unsaveThread(THREAD_ID), { id: THREAD_ID }],
        [
            'moveToChannel',
            'move_to_channel',
            (api) => api.threads.moveToChannel({ id: THREAD_ID, toChannel: TEST_CHANNEL_ID }),
            { id: THREAD_ID, to_channel: TEST_CHANNEL_ID },
        ],
        ['clearUnread', 'clear_unread', (api) => api.threads.clearUnread(1), { workspace_id: 1 }],
        [
            'muteThread',
            'mute',
            (api) => api.threads.muteThread({ id: THREAD_ID, minutes: 60 }),
            { id: THREAD_ID, minutes: 60 },
        ],
        ['unmuteThread', 'unmute', (api) => api.threads.unmuteThread(THREAD_ID), { id: THREAD_ID }],
    ]

    it.each(cases)(
        '%s sends POST with its arguments in the body',
        async (_, suffix, call, body) => {
            const sent = captureRequest(`${BASE}/threads/${suffix}`, {
                ...THREAD_RESPONSE,
                status: 'ok',
            })

            await call(new CommsApi(TEST_API_TOKEN))

            expect(sent).toEqual({ method: 'POST', body })
        },
    )
})
