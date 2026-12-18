import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { CommsApi } from '../comms-api'
import { server } from '../testUtils/msw-setup'
import {
    TEST_API_BASE_URL as BASE,
    TEST_API_TOKEN,
    TEST_CONVERSATION_ID,
    TEST_MESSAGE_ID,
} from '../testUtils/test-defaults'
import type { ConversationMessage } from '../types/entities'
import { generateId } from '../utils/uuidv7'

// The transport layer parses JSON, camelCases keys, and turns `*_ts`
// epoch seconds into Date fields. Wire fixtures here use the raw
// snake_case + `_ts` shape so the response goes through that pipeline
// like a real API response would.
const MESSAGE_RESPONSE = {
    id: 1,
    content: 'hi',
    creator: 1,
    conversation_id: TEST_CONVERSATION_ID,
    posted_ts: Math.floor(Date.now() / 1000),
    workspace_id: 1,
    obj_index: 0,
}

// Pins wire shape for conversation-messages: camelCase args → snake_case
// payload (via transport's `snakeCaseKeys`). The simplify pass removed
// hand-rolled snake-casing in this client; without these tests, a casing
// regression only surfaces against the real API.

describe('ConversationMessagesClient — wire serialization', () => {
    it('getMessages sends conversation_id / newer_than_ts / older_than_ts', async () => {
        const capturedUrls: URL[] = []
        server.use(
            http.get(`${BASE}/conversation_messages/get`, ({ request }) => {
                capturedUrls.push(new URL(request.url))
                return HttpResponse.json([])
            }),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        await api.conversationMessages.getMessages({
            conversationId: TEST_CONVERSATION_ID,
            newerThan: new Date('2026-01-01T00:00:00Z'),
            olderThan: new Date('2026-02-01T00:00:00Z'),
            limit: 50,
            cursor: 'abc',
        })

        expect(capturedUrls).toHaveLength(1)
        const params = (capturedUrls[0] as URL).searchParams
        expect(params.get('conversation_id')).toBe(TEST_CONVERSATION_ID)
        expect(params.get('newer_than_ts')).toBe(
            String(Math.floor(new Date('2026-01-01T00:00:00Z').getTime() / 1000)),
        )
        expect(params.get('older_than_ts')).toBe(
            String(Math.floor(new Date('2026-02-01T00:00:00Z').getTime() / 1000)),
        )
        expect(params.get('limit')).toBe('50')
        expect(params.get('cursor')).toBe('abc')
    })

    it('createMessage POSTs snake_case keys on the wire', async () => {
        const capturedBodies: Record<string, unknown>[] = []
        server.use(
            http.post(`${BASE}/conversation_messages/add`, async ({ request }) => {
                capturedBodies.push((await request.json()) as Record<string, unknown>)
                return HttpResponse.json(MESSAGE_RESPONSE)
            }),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        await api.conversationMessages.createMessage({
            conversationId: TEST_CONVERSATION_ID,
            content: 'hi',
            id: generateId(),
            directMentions: [42],
            directGroupMentions: ['EVERYONE'],
            notify: false,
        })

        expect(capturedBodies).toHaveLength(1)
        const body = capturedBodies[0] as Record<string, unknown>
        expect(body).toMatchObject({
            conversation_id: TEST_CONVERSATION_ID,
            content: 'hi',
            direct_mentions: [42],
            direct_group_mentions: ['EVERYONE'],
            notify: false,
        })
        expect(body.id).toBeTypeOf('string')
    })

    it('createMessage sends draftVersion so the post discards the draft', async () => {
        let body: Record<string, unknown> | undefined
        server.use(
            http.post(`${BASE}/conversation_messages/add`, async ({ request }) => {
                body = (await request.json()) as Record<string, unknown>
                return HttpResponse.json(MESSAGE_RESPONSE)
            }),
        )

        await new CommsApi(TEST_API_TOKEN).conversationMessages.createMessage({
            conversationId: TEST_CONVERSATION_ID,
            content: 'hi',
            draftVersion: 3,
        })

        expect(body?.draft_version).toBe(3)
    })
})

describe('ConversationMessagesClient — deleteMessage', () => {
    it('resolves when the API returns the deleted message instead of {status: "ok"}', async () => {
        let capturedBody: unknown
        server.use(
            http.post(`${BASE}/conversation_messages/remove`, async ({ request }) => {
                capturedBody = await request.json()
                return HttpResponse.json({
                    ...MESSAGE_RESPONSE,
                    id: TEST_MESSAGE_ID,
                    deleted: true,
                    deleted_by: 1,
                    version: 1,
                })
            }),
        )

        const api = new CommsApi(TEST_API_TOKEN)

        await expect(
            api.conversationMessages.deleteMessage(TEST_MESSAGE_ID),
        ).resolves.toBeUndefined()
        expect(capturedBody).toEqual({ id: TEST_MESSAGE_ID })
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

        await expect(
            api.conversationMessages.deleteMessage(TEST_MESSAGE_ID),
        ).resolves.toBeUndefined()
        expect(customFetch).toHaveBeenCalledTimes(1)
        expect(text).not.toHaveBeenCalled()
    })

    it('resolves on a 204 response with no body', async () => {
        server.use(
            http.post(
                `${BASE}/conversation_messages/remove`,
                () => new HttpResponse(null, { status: 204 }),
            ),
        )

        const api = new CommsApi(TEST_API_TOKEN)

        await expect(
            api.conversationMessages.deleteMessage(TEST_MESSAGE_ID),
        ).resolves.toBeUndefined()
    })

    it('still rejects on a non-2xx response', async () => {
        server.use(
            http.post(`${BASE}/conversation_messages/remove`, () =>
                HttpResponse.json({ error: 'not found' }, { status: 404 }),
            ),
        )

        const api = new CommsApi(TEST_API_TOKEN)

        await expect(api.conversationMessages.deleteMessage(TEST_MESSAGE_ID)).rejects.toMatchObject(
            {
                httpStatusCode: 404,
                responseData: { error: 'not found' },
            },
        )
    })
})

describe('ConversationMessagesClient — pins', () => {
    it.each([
        ['pinMessage', 'pin', 1_700_000_000, new Date('2023-11-14T22:13:20Z'), 2],
        ['unpinMessage', 'unpin', null, null, null],
    ] as const)(
        '%s POSTs the message id and returns who pinned it and when',
        async (method, suffix, pinnedTs, pinnedDate, pinnedBy) => {
            let body: unknown
            server.use(
                http.post(`${BASE}/conversation_messages/${suffix}`, async ({ request }) => {
                    body = await request.json()
                    return HttpResponse.json({
                        ...MESSAGE_RESPONSE,
                        id: TEST_MESSAGE_ID,
                        pinned_ts: pinnedTs,
                        pinned_by: pinnedBy,
                    })
                }),
            )

            const api = new CommsApi(TEST_API_TOKEN)
            const message = await api.conversationMessages[method](TEST_MESSAGE_ID)

            expect(body).toEqual({ id: TEST_MESSAGE_ID })
            expect(message.pinnedDate).toEqual(pinnedDate)
            expect(message.pinnedBy).toBe(pinnedBy)
        },
    )

    it('getPinnedMessages sends conversation_id and returns the pinned messages', async () => {
        let params: URLSearchParams | undefined
        server.use(
            http.get(`${BASE}/conversation_messages/get_pinned`, ({ request }) => {
                params = new URL(request.url).searchParams
                return HttpResponse.json([
                    {
                        ...MESSAGE_RESPONSE,
                        id: TEST_MESSAGE_ID,
                        pinned_ts: 1_700_000_000,
                        pinned_by: 2,
                    },
                ])
            }),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        const messages = await api.conversationMessages.getPinnedMessages(TEST_CONVERSATION_ID)

        expect(params?.get('conversation_id')).toBe(TEST_CONVERSATION_ID)
        expect(messages.map((message) => [message.id, message.pinnedBy])).toEqual([
            [TEST_MESSAGE_ID, 2],
        ])
    })
})

describe('ConversationMessagesClient — deleted messages', () => {
    // The API keeps a deleted message in place, with "-" as its content and `deleted: true`.
    const DELETED_MESSAGE_RESPONSE = { ...MESSAGE_RESPONSE, id: 2, content: '-', deleted: true }

    it('getMessages keeps the deleted flag the API sends', async () => {
        server.use(
            http.get(`${BASE}/conversation_messages/get`, () =>
                HttpResponse.json([
                    { ...MESSAGE_RESPONSE, deleted: false },
                    DELETED_MESSAGE_RESPONSE,
                ]),
            ),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        const messages = await api.conversationMessages.getMessages({
            conversationId: TEST_CONVERSATION_ID,
        })

        expect(messages.map((m) => [m.id, m.deleted, m.isDeleted])).toEqual([
            ['1', false, false],
            ['2', true, true],
        ])
    })

    it('getMessage keeps the deleted flag the API sends', async () => {
        server.use(
            http.get(`${BASE}/conversation_messages/getone`, () =>
                HttpResponse.json(DELETED_MESSAGE_RESPONSE),
            ),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        const message = await api.conversationMessages.getMessage('2')

        expect(message.deleted).toBe(true)
        expect(message.isDeleted).toBe(true)
    })

    it('keeps isDeleted and deleted optional in the ConversationMessage type', () => {
        // Compiles only while neither field is required, so typed fixtures without them still work.
        const message: ConversationMessage = {
            id: '1',
            content: 'hi',
            creator: 1,
            conversationId: TEST_CONVERSATION_ID,
            posted: new Date(),
            workspaceId: 1,
            url: 'https://comms.todoist.com/1/msg/1',
        }
        expect(message).not.toHaveProperty('isDeleted')
    })
})
