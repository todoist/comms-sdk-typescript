import { http, HttpResponse } from 'msw'
import { describe, expect, expectTypeOf, it, vi } from 'vitest'
import { CommsApi } from '../comms-api'
import { server } from '../testUtils/msw-setup'
import {
    TEST_API_BASE_URL as BASE,
    TEST_API_TOKEN,
    TEST_CHANNEL_ID,
    TEST_COMMENT_ID,
    TEST_THREAD_ID,
} from '../testUtils/test-defaults'
import { CreateCommentArgsSchema } from '../types/requests'

// These tests pin the wire shape of `comments-client` — every camelCase
// field on the args side ends up snake_case on the wire (via
// `snakeCaseKeys` in the transport layer). The simplify pass dropped
// hand-rolled snake-casing inside the client, so this is the only thing
// that catches a casing regression locally.

describe('CommentsClient — wire serialization', () => {
    it('createComment sends draftVersion so the post discards the reply draft', async () => {
        let body: Record<string, unknown> | undefined
        server.use(
            http.post(`${BASE}/comments/add`, async ({ request }) => {
                body = (await request.json()) as Record<string, unknown>
                return HttpResponse.json({
                    id: TEST_COMMENT_ID,
                    thread_id: TEST_THREAD_ID,
                    channel_id: TEST_CHANNEL_ID,
                    creator: 1,
                    content: 'hello',
                    posted_ts: 1731490000,
                    workspace_id: 1,
                    system_message: null,
                })
            }),
        )

        await new CommsApi(TEST_API_TOKEN).comments.createComment({
            threadId: TEST_THREAD_ID,
            content: 'hello',
            draftVersion: 7,
        })

        expect(body?.draft_version).toBe(7)
    })

    it.each([
        { clientRequestId: 'abc', expected: { client_request_id: 'abc' } },
        { clientRequestId: undefined, expected: {} },
    ])(
        'createComment preserves clientRequestId=$clientRequestId through schema parsing and serialization',
        async ({ clientRequestId, expected }) => {
            let capturedBody: unknown
            server.use(
                http.post(`${BASE}/comments/add`, async ({ request }) => {
                    capturedBody = await request.json()
                    return HttpResponse.json({
                        id: TEST_COMMENT_ID,
                        thread_id: TEST_THREAD_ID,
                        channel_id: TEST_CHANNEL_ID,
                        creator: 1,
                        content: 'hello',
                        posted_ts: 1_609_459_200,
                        workspace_id: 1,
                        system_message: null,
                    })
                }),
            )

            const api = new CommsApi(TEST_API_TOKEN)
            const args = CreateCommentArgsSchema.parse({
                threadId: TEST_THREAD_ID,
                content: 'hello',
                ...(clientRequestId === undefined ? {} : { clientRequestId }),
            })
            const comment = await api.comments.createComment(args)

            expect(capturedBody).toEqual({
                thread_id: TEST_THREAD_ID,
                content: 'hello',
                id: expect.any(String),
                ...expected,
            })
            expect(comment.id).toBe(TEST_COMMENT_ID)
            expect(comment.content).toBe('hello')
            expect(comment.threadId).toBe(TEST_THREAD_ID)
        },
    )

    it('getComments sends thread_id / newer_than_ts / older_than_ts on the URL', async () => {
        const capturedUrls: URL[] = []
        server.use(
            http.get(`${BASE}/comments/get`, ({ request }) => {
                capturedUrls.push(new URL(request.url))
                return HttpResponse.json([])
            }),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        await api.comments.getComments({
            threadId: TEST_THREAD_ID,
            newerThan: new Date('2026-01-01T00:00:00Z'),
            olderThan: new Date('2026-02-01T00:00:00Z'),
            limit: 50,
        })

        expect(capturedUrls).toHaveLength(1)
        const params = (capturedUrls[0] as URL).searchParams
        expect(params.get('thread_id')).toBe(TEST_THREAD_ID)
        expect(params.get('newer_than_ts')).toBe(
            String(Math.floor(new Date('2026-01-01T00:00:00Z').getTime() / 1000)),
        )
        expect(params.get('older_than_ts')).toBe(
            String(Math.floor(new Date('2026-02-01T00:00:00Z').getTime() / 1000)),
        )
        expect(params.get('limit')).toBe('50')
    })

    it('getComment parses the bare comment object returned by getone', async () => {
        const responseChannelId = '7YpL3oZ4kZ9vP7Q1tR2sX3y'
        server.use(
            http.get(`${BASE}/comments/getone`, ({ request }) => {
                expect(new URL(request.url).searchParams.get('id')).toBe(TEST_COMMENT_ID)
                // `getone` returns the comment at the top level, not wrapped in `{ comment }`.
                return HttpResponse.json({
                    id: TEST_COMMENT_ID,
                    thread_id: TEST_THREAD_ID,
                    channel_id: responseChannelId,
                    creator: 1,
                    content: 'hello',
                    posted_ts: Math.floor(Date.now() / 1000),
                    workspace_id: 1,
                    system_message: null,
                })
            }),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        const comment = await api.comments.getComment(TEST_COMMENT_ID)

        expect(comment.id).toBe(TEST_COMMENT_ID)
        expect(comment.content).toBe('hello')
        expect(comment.threadId).toBe(TEST_THREAD_ID)
    })

    it('markPosition POSTs thread_id and comment_id as snake_case', async () => {
        let capturedBody: Record<string, unknown> | null = null
        server.use(
            http.post(`${BASE}/comments/mark_position`, async ({ request }) => {
                capturedBody = (await request.json()) as Record<string, unknown>
                return HttpResponse.json({ status: 'ok' })
            }),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        await api.comments.markPosition({
            threadId: TEST_THREAD_ID,
            commentId: TEST_COMMENT_ID,
        })

        expect(capturedBody).toEqual({
            thread_id: TEST_THREAD_ID,
            comment_id: TEST_COMMENT_ID,
        })
    })
})

describe('CommentsClient — baseUrl in entity links', () => {
    it('roots the returned comment url at the configured baseUrl', async () => {
        const customBase = 'https://comms.example.com'
        const responseChannelId = '7YpL3oZ4kZ9vP7Q1tR2sX3y'
        const responseCommentId = '7YpL3oZ4kZ9vP7Q1tR2sX41'
        server.use(
            http.post(`${customBase}/api/v1.0/comments/add`, () =>
                HttpResponse.json({
                    id: responseCommentId,
                    thread_id: TEST_THREAD_ID,
                    channel_id: responseChannelId,
                    creator: 1,
                    content: 'hello',
                    posted_ts: Math.floor(Date.now() / 1000),
                    workspace_id: 1,
                    system_message: null,
                }),
            ),
        )

        const api = new CommsApi(TEST_API_TOKEN, { baseUrl: customBase })
        const comment = await api.comments.createComment({
            threadId: TEST_THREAD_ID,
            content: 'hello',
        })

        expect(comment.url).toBe(
            `${customBase}/1/ch/${responseChannelId}/t/${TEST_THREAD_ID}/c/${responseCommentId}`,
        )
    })

    it('strips a trailing slash on baseUrl so links do not double up', async () => {
        const responseChannelId = '7YpL3oZ4kZ9vP7Q1tR2sX3y'
        const responseCommentId = '7YpL3oZ4kZ9vP7Q1tR2sX41'
        server.use(
            http.post('https://comms.example.com/api/v1.0/comments/add', () =>
                HttpResponse.json({
                    id: responseCommentId,
                    thread_id: TEST_THREAD_ID,
                    channel_id: responseChannelId,
                    creator: 1,
                    content: 'hello',
                    posted_ts: Math.floor(Date.now() / 1000),
                    workspace_id: 1,
                    system_message: null,
                }),
            ),
        )

        const api = new CommsApi(TEST_API_TOKEN, { baseUrl: 'https://comms.example.com/' })
        const comment = await api.comments.createComment({
            threadId: TEST_THREAD_ID,
            content: 'hello',
        })

        expect(comment.url).toBe(
            `https://comms.example.com/1/ch/${responseChannelId}/t/${TEST_THREAD_ID}/c/${responseCommentId}`,
        )
    })
})

describe('CommentsClient — deleteComment', () => {
    it('resolves when the API returns the deleted comment instead of {status: "ok"}', async () => {
        let capturedBody: unknown
        server.use(
            http.post(`${BASE}/comments/remove`, async ({ request }) => {
                capturedBody = await request.json()
                return HttpResponse.json({
                    id: TEST_COMMENT_ID,
                    workspace_id: 1,
                    channel_id: TEST_CHANNEL_ID,
                    thread_id: TEST_THREAD_ID,
                    creator: 1,
                    posted_ts: 1794994991,
                    content: '-',
                    deleted: true,
                    deleted_by: 1,
                    version: 1,
                    reactions: {},
                })
            }),
        )

        const api = new CommsApi(TEST_API_TOKEN)

        await expect(api.comments.deleteComment(TEST_COMMENT_ID)).resolves.toBeUndefined()
        expect(capturedBody).toEqual({ id: TEST_COMMENT_ID })
    })

    it('resolves without reading the body of a successful response', async () => {
        const text = vi.fn().mockRejectedValue(new Error('body stream failed'))
        const customFetch = vi.fn().mockResolvedValue({
            ok: true,
            status: 200,
            statusText: 'OK',
            headers: {},
            text,
            json: text,
        })

        const api = new CommsApi(TEST_API_TOKEN, { customFetch })

        await expect(api.comments.deleteComment(TEST_COMMENT_ID)).resolves.toBeUndefined()
        expect(customFetch).toHaveBeenCalledTimes(1)
        expect(text).not.toHaveBeenCalled()
    })

    it('resolves on a 204 response with no body', async () => {
        server.use(
            http.post(`${BASE}/comments/remove`, () => new HttpResponse(null, { status: 204 })),
        )

        const api = new CommsApi(TEST_API_TOKEN)

        await expect(api.comments.deleteComment(TEST_COMMENT_ID)).resolves.toBeUndefined()
    })

    it('still rejects on a non-2xx response', async () => {
        server.use(
            http.post(`${BASE}/comments/remove`, () =>
                HttpResponse.json({ error: 'not found' }, { status: 404 }),
            ),
        )

        const api = new CommsApi(TEST_API_TOKEN)

        await expect(api.comments.deleteComment(TEST_COMMENT_ID)).rejects.toMatchObject({
            httpStatusCode: 404,
            responseData: { error: 'not found' },
        })
    })
})

describe('CommentsClient — reactions', () => {
    it('getComments returns the user IDs that reacted with each emoji', async () => {
        server.use(
            http.get(`${BASE}/comments/get`, () =>
                HttpResponse.json([
                    {
                        id: TEST_COMMENT_ID,
                        thread_id: TEST_THREAD_ID,
                        channel_id: TEST_CHANNEL_ID,
                        creator: 1,
                        content: 'Vote: 1️⃣ Thursday, 2️⃣ Friday',
                        posted_ts: 1_609_459_200,
                        workspace_id: 1,
                        system_message: null,
                        reactions: { '1️⃣': [1, 2], '2️⃣': [3] },
                    },
                ]),
            ),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        const [comment] = await api.comments.getComments({ threadId: TEST_THREAD_ID })

        expect(comment?.reactions).toEqual({ '1️⃣': [1, 2], '2️⃣': [3] })
        expectTypeOf(comment?.reactions).toEqualTypeOf<
            Record<string, number[]> | null | undefined
        >()
    })
})

describe('CommentsClient — pins', () => {
    const COMMENT_RESPONSE = {
        id: TEST_COMMENT_ID,
        thread_id: TEST_THREAD_ID,
        channel_id: TEST_CHANNEL_ID,
        creator: 1,
        content: 'hello',
        posted_ts: 1_609_459_200,
        workspace_id: 1,
        system_message: null,
    }

    it.each([
        ['pinComment', 'pin', 1_700_000_000, new Date('2023-11-14T22:13:20Z'), 2],
        ['unpinComment', 'unpin', null, null, null],
    ] as const)(
        '%s POSTs the comment id and returns who pinned it and when',
        async (method, suffix, pinnedTs, pinnedDate, pinnedBy) => {
            let body: unknown
            server.use(
                http.post(`${BASE}/comments/${suffix}`, async ({ request }) => {
                    body = await request.json()
                    return HttpResponse.json({
                        ...COMMENT_RESPONSE,
                        pinned_ts: pinnedTs,
                        pinned_by: pinnedBy,
                    })
                }),
            )

            const api = new CommsApi(TEST_API_TOKEN)
            const comment = await api.comments[method](TEST_COMMENT_ID)

            expect(body).toEqual({ id: TEST_COMMENT_ID })
            expect(comment.pinnedDate).toEqual(pinnedDate)
            expect(comment.pinnedBy).toBe(pinnedBy)
        },
    )

    it('getPinnedComments sends thread_id and returns the pinned comments', async () => {
        let params: URLSearchParams | undefined
        server.use(
            http.get(`${BASE}/comments/get_pinned`, ({ request }) => {
                params = new URL(request.url).searchParams
                return HttpResponse.json([
                    { ...COMMENT_RESPONSE, pinned_ts: 1_700_000_000, pinned_by: 2 },
                ])
            }),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        const comments = await api.comments.getPinnedComments(TEST_THREAD_ID)

        expect(params?.get('thread_id')).toBe(TEST_THREAD_ID)
        expect(comments.map((comment) => [comment.id, comment.pinnedBy])).toEqual([
            [TEST_COMMENT_ID, 2],
        ])
    })
})
