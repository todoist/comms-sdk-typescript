import { z } from 'zod'
import { ENDPOINT_DRAFTS } from '../consts/endpoints'
import { request } from '../transport/http-client'
import {
    type Draft,
    DraftSchema,
    type RemoveDraftResponse,
    RemoveDraftResponseSchema,
    type SaveDraftResponse,
    SaveDraftResponseSchema,
} from '../types/entities'
import type {
    DraftTarget,
    GetDraftsArgs,
    RemoveDraftArgs,
    UpdateDraftArgs,
} from '../types/requests'
import { resolveReferenceId } from '../utils/uuidv7'
import { BaseClient } from './base-client'

export const DraftListSchema = z.array(DraftSchema)

/**
 * Client for `/api/v1.0/drafts/`: the current user's unsent drafts of new
 * threads, thread replies (`comment`) and conversation messages (`message`).
 * Drafts are private to their author, and saving one notifies nobody.
 *
 * A draft has no id: its `kind` and target address it, one per target. Every
 * write sends the `version` last read as `baseVersion` (`0` to create), and
 * fails with a 409 ({@link isDraftConflict}) when the stored draft moved on.
 *
 * Reading or writing `thread` and `comment` drafts needs the
 * `comms:content:*` scopes; `message` drafts need `comms:messages:*`.
 * `getDrafts` returns only the kinds the token can read.
 *
 * To post a draft, pass its `version` as `draftVersion` to `createThread`,
 * `createComment` or `createMessage`: the post discards the draft in the same
 * transaction. A new-thread draft must be posted with its `threadId` as the
 * thread's `id`.
 */
export class DraftsClient extends BaseClient {
    /**
     * Gets the current user's live drafts in a workspace.
     *
     * @param args - The arguments for getting drafts.
     * @param args.workspaceId - The workspace ID.
     * @param args.kind - With a target, gets only that draft.
     * @returns Every draft the token can read, or with a target, at most one.
     *
     * @example
     * ```typescript
     * const [reply] = await api.drafts.getDrafts({
     *   workspaceId: 123,
     *   kind: 'comment',
     *   threadId: '7YpL3oZ4kZ9vP7Q1tR2sX3z',
     * })
     * ```
     */
    async getDrafts(args: GetDraftsArgs): Promise<Draft[]> {
        const payload =
            args.kind === undefined
                ? { workspaceId: args.workspaceId }
                : { workspaceId: args.workspaceId, kind: args.kind, ...validTarget(args) }
        return request<Draft[]>({
            httpMethod: 'GET',
            baseUri: this.getBaseUri(),
            relativePath: `${ENDPOINT_DRAFTS}/get`,
            apiToken: this.apiToken,
            payload,
            headers: this.headers,
            customFetch: this.customFetch,
        }).then((response) => DraftListSchema.parse(response.data))
    }

    /**
     * Creates or updates a draft. Only the fields passed change. Leave out
     * every field you don't mean to change: the Comms apps edit the same
     * draft.
     *
     * Pass `baseVersion: 0` to create. That fails with a 409 when the user
     * already has a live draft there, so their draft is never replaced. Pass
     * the `version` last read to update. That fails with a 409 when the draft
     * changed, was posted or was discarded since. A 409 writes nothing, and
     * {@link getDraftConflict} reports the stored version.
     *
     * @param args - The draft's `kind` and target, `baseVersion`, and the
     *   fields to change. A new `thread` draft needs `channelId`.
     * @returns The stored draft, or when the write left it with no title,
     *   text, attachments or task links, the tombstone it was discarded to.
     *   `deleted` tells them apart. Either way, `version` is the next
     *   `baseVersion`.
     *
     * @example
     * ```typescript
     * const saved = await api.drafts.updateDraft({
     *   workspaceId: 123,
     *   kind: 'comment',
     *   threadId: '7YpL3oZ4kZ9vP7Q1tR2sX3z',
     *   baseVersion: 0,
     *   content: 'Sounds good, I will look at it tomorrow.',
     * })
     * ```
     */
    async updateDraft(args: UpdateDraftArgs): Promise<SaveDraftResponse> {
        const channel =
            args.kind === 'thread' && args.channelId !== undefined
                ? { channelId: resolveReferenceId(args.channelId, 'channelId') }
                : {}
        return request<SaveDraftResponse>({
            httpMethod: 'POST',
            baseUri: this.getBaseUri(),
            relativePath: `${ENDPOINT_DRAFTS}/update`,
            apiToken: this.apiToken,
            payload: { ...args, ...validTarget(args), ...channel },
            headers: this.headers,
            customFetch: this.customFetch,
        }).then((response) => SaveDraftResponseSchema.parse(response.data))
    }

    /**
     * Discards one of the user's drafts. A missing or already discarded draft
     * also succeeds. A stale `baseVersion` fails with a 409
     * ({@link isDraftConflict}): the draft changed since it was read.
     *
     * @param args - The draft's `kind` and target, and the `version` last
     *   read as `baseVersion`.
     * @returns The tombstone's `version`, the next `baseVersion`: `0` when no
     *   draft was ever stored on the target.
     */
    async removeDraft(args: RemoveDraftArgs): Promise<RemoveDraftResponse> {
        return request<RemoveDraftResponse>({
            httpMethod: 'POST',
            baseUri: this.getBaseUri(),
            relativePath: `${ENDPOINT_DRAFTS}/remove`,
            apiToken: this.apiToken,
            payload: {
                workspaceId: args.workspaceId,
                kind: args.kind,
                ...validTarget(args),
                baseVersion: args.baseVersion,
            },
            headers: this.headers,
            customFetch: this.customFetch,
        }).then((response) => RemoveDraftResponseSchema.parse(response.data))
    }
}

/** Checks the target id the draft's kind needs, before the request leaves the SDK. */
function validTarget(target: DraftTarget): { threadId: string } | { conversationId: string } {
    return target.kind === 'message'
        ? { conversationId: resolveReferenceId(target.conversationId, 'conversationId') }
        : { threadId: resolveReferenceId(target.threadId, 'threadId') }
}
