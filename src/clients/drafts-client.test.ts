import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { CommsApi } from '../comms-api'
import { server } from '../testUtils/msw-setup'
import {
    TEST_API_BASE_URL as BASE,
    TEST_API_TOKEN,
    TEST_CHANNEL_ID,
    TEST_THREAD_ID,
} from '../testUtils/test-defaults'
import { getDraftConflict, isDraftConflict, isMalformedId } from '../types/errors'
import { UuidV7Error } from '../utils/uuidv7'

// Base58 UUIDv7-shaped, as the client validates target ids.
const CONVERSATION_ID = 'ChfC2MaWwTPX992DJjGQb'
const NEW_THREAD_ID = 'ChfC2MaWwTPX985gayCJs'

const commentDraftWire = {
    workspace_id: 1,
    kind: 'comment',
    thread_id: TEST_THREAD_ID,
    channel_id: TEST_CHANNEL_ID,
    conversation_id: null,
    title: null,
    content: 'Half-written reply',
    recipients: 'EVERYONE_IN_THREAD',
    groups: [],
    direct_mentions: [7],
    direct_group_mentions: [],
    attachments: [
        {
            attachment_id: 'att-1',
            url: 'https://example.com/files/v1/plan.pdf',
            url_type: 'file',
            file_name: 'plan.pdf',
            file_size: 12345,
        },
    ],
    task_links: [],
    is_closing_thread: false,
    made_to_conclude: false,
    version: 7,
    created_ts: 1731490000,
    updated_ts: 1731500100,
    edited_ts: 1731500000,
}

const commentDraft = {
    workspaceId: 1,
    kind: 'comment',
    threadId: TEST_THREAD_ID,
    channelId: TEST_CHANNEL_ID,
    conversationId: null,
    title: null,
    content: 'Half-written reply',
    recipients: 'EVERYONE_IN_THREAD',
    groups: [],
    directMentions: [7],
    directGroupMentions: [],
    attachments: [
        {
            attachmentId: 'att-1',
            url: 'https://example.com/files/v1/plan.pdf',
            urlType: 'file',
            fileName: 'plan.pdf',
            fileSize: 12345,
        },
    ],
    taskLinks: [],
    isClosingThread: false,
    madeToConclude: false,
    version: 7,
    created: new Date('2024-11-13T09:26:40Z'),
    updated: new Date('2024-11-13T12:15:00Z'),
    edited: new Date('2024-11-13T12:13:20Z'),
    deleted: false,
}

function capturePost(path: string, response: unknown, status = 200) {
    const received: { body?: Record<string, unknown> } = {}
    server.use(
        http.post(`${BASE}/drafts/${path}`, async ({ request }) => {
            received.body = (await request.json()) as Record<string, unknown>
            return HttpResponse.json(response as Record<string, unknown>, { status })
        }),
    )
    return received
}

function conflict(extra: unknown) {
    return { error_code: 230, error_string: 'Draft conflict', error_extra: extra }
}

describe('DraftsClient', () => {
    describe('getDrafts', () => {
        it('gets the workspace drafts and parses them', async () => {
            let query: string | undefined
            server.use(
                http.get(`${BASE}/drafts/get`, ({ request }) => {
                    query = new URL(request.url).search
                    return HttpResponse.json([commentDraftWire])
                }),
            )

            const drafts = await new CommsApi(TEST_API_TOKEN).drafts.getDrafts({ workspaceId: 1 })

            expect(query).toBe('?workspace_id=1')
            expect(drafts).toEqual([commentDraft])
        })

        it('gets one draft by kind and target', async () => {
            let params: URLSearchParams | undefined
            server.use(
                http.get(`${BASE}/drafts/get`, ({ request }) => {
                    params = new URL(request.url).searchParams
                    return HttpResponse.json([])
                }),
            )

            const drafts = await new CommsApi(TEST_API_TOKEN).drafts.getDrafts({
                workspaceId: 1,
                kind: 'message',
                conversationId: CONVERSATION_ID,
            })

            expect(Object.fromEntries(params ?? [])).toEqual({
                workspace_id: '1',
                kind: 'message',
                conversation_id: CONVERSATION_ID,
            })
            expect(drafts).toEqual([])
        })
    })

    describe('updateDraft', () => {
        it('creates a reply draft with base version 0 and only the fields given', async () => {
            const received = capturePost('update', { ...commentDraftWire, version: 1 })

            const saved = await new CommsApi(TEST_API_TOKEN).drafts.updateDraft({
                workspaceId: 1,
                kind: 'comment',
                threadId: TEST_THREAD_ID,
                baseVersion: 0,
                content: 'Half-written reply',
            })

            expect(received.body).toEqual({
                workspace_id: 1,
                kind: 'comment',
                thread_id: TEST_THREAD_ID,
                base_version: 0,
                content: 'Half-written reply',
            })
            expect(saved).toEqual({ ...commentDraft, version: 1 })
        })

        it('sends a new-thread draft with its future thread id and channel', async () => {
            const received = capturePost('update', commentDraftWire)

            await new CommsApi(TEST_API_TOKEN).drafts.updateDraft({
                workspaceId: 1,
                kind: 'thread',
                threadId: NEW_THREAD_ID,
                channelId: TEST_CHANNEL_ID,
                baseVersion: 0,
                title: 'Plan',
                content: 'Draft body',
            })

            expect(received.body).toEqual({
                workspace_id: 1,
                kind: 'thread',
                thread_id: NEW_THREAD_ID,
                channel_id: TEST_CHANNEL_ID,
                base_version: 0,
                title: 'Plan',
                content: 'Draft body',
            })
        })

        it('sends null to clear a new-thread title', async () => {
            const received = capturePost('update', commentDraftWire)

            await new CommsApi(TEST_API_TOKEN).drafts.updateDraft({
                workspaceId: 1,
                kind: 'thread',
                threadId: NEW_THREAD_ID,
                baseVersion: 2,
                title: null,
            })

            expect(received.body).toEqual({
                workspace_id: 1,
                kind: 'thread',
                thread_id: NEW_THREAD_ID,
                base_version: 2,
                title: null,
            })
        })

        it('returns the tombstone when the write left the draft empty, so it was discarded', async () => {
            capturePost('update', {
                workspace_id: 1,
                kind: 'comment',
                thread_id: TEST_THREAD_ID,
                conversation_id: null,
                version: 4,
                deleted: true,
            })

            const saved = await new CommsApi(TEST_API_TOKEN).drafts.updateDraft({
                workspaceId: 1,
                kind: 'comment',
                threadId: TEST_THREAD_ID,
                baseVersion: 3,
                content: '',
            })

            expect(saved).toEqual({
                workspaceId: 1,
                kind: 'comment',
                threadId: TEST_THREAD_ID,
                conversationId: null,
                version: 4,
                deleted: true,
            })
        })

        it('returns version 0 for an empty save where no draft was ever stored', async () => {
            capturePost('update', {
                workspace_id: 1,
                kind: 'message',
                thread_id: null,
                conversation_id: CONVERSATION_ID,
                version: 0,
                deleted: true,
            })

            const saved = await new CommsApi(TEST_API_TOKEN).drafts.updateDraft({
                workspaceId: 1,
                kind: 'message',
                conversationId: CONVERSATION_ID,
                baseVersion: 0,
                content: '',
            })

            expect(saved).toEqual({
                workspaceId: 1,
                kind: 'message',
                threadId: null,
                conversationId: CONVERSATION_ID,
                version: 0,
                deleted: true,
            })
        })

        it('rejects a malformed target id before sending anything', async () => {
            const received = capturePost('update', commentDraftWire)

            await expect(
                new CommsApi(TEST_API_TOKEN).drafts.updateDraft({
                    workspaceId: 1,
                    kind: 'comment',
                    threadId: 'not-an-id',
                    baseVersion: 0,
                    content: 'Hi',
                }),
            ).rejects.toThrow(UuidV7Error)
            expect(received.body).toBeUndefined()
        })

        it('reports the stored version when a create finds a live draft', async () => {
            capturePost('update', conflict({ version: 7, deleted: false }), 409)

            const error = await new CommsApi(TEST_API_TOKEN).drafts
                .updateDraft({
                    workspaceId: 1,
                    kind: 'comment',
                    threadId: TEST_THREAD_ID,
                    baseVersion: 0,
                    content: 'Hi',
                })
                .catch((e: unknown) => e)

            expect(isDraftConflict(error)).toBe(true)
            expect(getDraftConflict(error)).toEqual({ version: 7, deleted: false })
        })

        it('reports a draft posted or discarded since it was read', async () => {
            capturePost('update', conflict({ version: 9, deleted: true }), 409)

            const error = await new CommsApi(TEST_API_TOKEN).drafts
                .updateDraft({
                    workspaceId: 1,
                    kind: 'message',
                    conversationId: CONVERSATION_ID,
                    baseVersion: 8,
                    content: 'Late edit',
                })
                .catch((e: unknown) => e)

            expect(getDraftConflict(error)).toEqual({ version: 9, deleted: true })
        })
    })

    describe('removeDraft', () => {
        it('discards a draft by kind, target and base version', async () => {
            const received = capturePost('remove', { version: 8, deleted: true })

            const result = await new CommsApi(TEST_API_TOKEN).drafts.removeDraft({
                workspaceId: 1,
                kind: 'comment',
                threadId: TEST_THREAD_ID,
                baseVersion: 7,
            })

            expect(received.body).toEqual({
                workspace_id: 1,
                kind: 'comment',
                thread_id: TEST_THREAD_ID,
                base_version: 7,
            })
            expect(result).toEqual({ version: 8, deleted: true })
        })

        it('fails with a draft conflict when the draft changed since it was read', async () => {
            capturePost('remove', conflict({ version: 8, deleted: false }), 409)

            const error = await new CommsApi(TEST_API_TOKEN).drafts
                .removeDraft({
                    workspaceId: 1,
                    kind: 'comment',
                    threadId: TEST_THREAD_ID,
                    baseVersion: 7,
                })
                .catch((e: unknown) => e)

            expect(getDraftConflict(error)).toEqual({ version: 8, deleted: false })
        })
    })
})

describe('getDraftConflict', () => {
    it('is null for a 409 with another code', async () => {
        capturePost(
            'update',
            { error_code: 217, error_string: 'Malformed id', error_extra: { version: 1 } },
            409,
        )

        const error = await new CommsApi(TEST_API_TOKEN).drafts
            .updateDraft({
                workspaceId: 1,
                kind: 'comment',
                threadId: TEST_THREAD_ID,
                baseVersion: 0,
                content: 'Hi',
            })
            .catch((e: unknown) => e)

        expect(isMalformedId(error)).toBe(true)
        expect(isDraftConflict(error)).toBe(false)
        expect(getDraftConflict(error)).toBeNull()
    })

    it('is null when the conflict carries no state', async () => {
        capturePost('update', conflict(null), 409)

        const error = await new CommsApi(TEST_API_TOKEN).drafts
            .updateDraft({
                workspaceId: 1,
                kind: 'comment',
                threadId: TEST_THREAD_ID,
                baseVersion: 0,
                content: 'Hi',
            })
            .catch((e: unknown) => e)

        expect(isDraftConflict(error)).toBe(true)
        expect(getDraftConflict(error)).toBeNull()
    })
})
