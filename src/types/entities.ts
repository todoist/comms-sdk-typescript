import { z } from 'zod'
import { getFullCommsURL } from '../utils/url-helpers'
import { CHANNEL_ICON_NAMES, GROUP_ID_MARKERS, USER_TYPES } from './enums'

// EVERYONE / EVERYONE_IN_THREAD / GROUP_ID_MARKERS / GroupId / GroupIdMarker
// are defined in `./enums` (re-exported through `./index`) to keep this
// module from depending back on `./enums` for them. They're available
// from the same public surface (`@todoist/comms-sdk`) either way.

// Reusable schema for system messages that can be either a string or an
// object. Nullable — the backend returns `null` when there is no system
// message.
export const SystemMessageSchema = z.union([z.string(), z.unknown()]).nullable().optional()

/**
 * Shared `{ status: "ok" }` response shape. Pinned to the literal `'ok'`
 * so a regression on the backend (e.g. a status code change) surfaces as
 * a parse error here instead of being silently typed away. Most write
 * endpoints that don't return an entity use this — archive / unarchive /
 * mark-read / mark-all-read / mute / clear-unread / etc.
 */
export const StatusOkSchema = z.object({ status: z.literal('ok') })
export type StatusOk = z.infer<typeof StatusOkSchema>

export const HookSubscribeResponseSchema = StatusOkSchema.extend({
    id: z.number().int(),
})

export type HookSubscribeResponse = z.infer<typeof HookSubscribeResponseSchema>

// Attachment entity from API. Mirrors the canonical backend shape produced
// by `unify_attachments` / `validate_file_attachment_json`. Only
// `attachmentId` and `urlType` are guaranteed; everything else depends on
// the attachment kind (file vs image vs link preview vs unfurled GIF).
// Loose: unknown keys from the backend pass through rather than being
// stripped, so newly-added or off-spec fields stay accessible to callers.
const attachmentShape = {
    attachmentId: z.string(),
    urlType: z.string(),
    title: z.string().nullable().optional(),
    url: z.string().nullable().optional(),
    fileName: z.string().nullable().optional(),
    fileSize: z.number().int().nonnegative().nullable().optional(),
    underlyingType: z.string().nullable().optional(),
    description: z.string().nullable().optional(),
    image: z.string().nullable().optional(),
    imageWidth: z.number().int().nonnegative().nullable().optional(),
    imageHeight: z.number().int().nonnegative().nullable().optional(),
    duration: z.string().nullable().optional(),
    uploadState: z.string().nullable().optional(),
    video: z.string().nullable().optional(),
    videoType: z.string().nullable().optional(),
    videoAutoPlay: z.boolean().nullable().optional(),
}

export const AttachmentSchema = z.object(attachmentShape).loose()

// Reactions on a thread, comment or message: each emoji, with the IDs of the users who reacted with it.
const ReactionsSchema = z.record(z.string(), z.array(z.number()))

export type Attachment = z.infer<typeof AttachmentSchema>

// Request-side attachment schema. Unlike the loose response `AttachmentSchema`,
// this strips unknown keys so caller typos / off-spec fields are dropped instead
// of being forwarded on the wire. Use this for `*Args` request schemas.
export const RequestAttachmentSchema = z.object(attachmentShape)

export type RequestAttachment = z.infer<typeof RequestAttachmentSchema>

// Clients that don't model `scope` can store `{}`, and the backend omits unset fields.
export const StatusEffectSchema = z.object({
    scope: z.object({ mode: z.string().optional() }).optional(),
})

// Shared user status. It lives on the Todoist account, so Comms, Todoist and
// automations all see the same one. `activeUntil` is an RFC 3339 string, and an
// expired status is returned as `null` rather than as an expired object. A
// status needs a message, an emoji or both, so either can be missing.
export const UserStatusSchema = z.object({
    message: z.string().nullable().optional(),
    emoji: z.string().nullable().optional(),
    activeUntil: z.string().nullable().optional(),
    effects: z
        .object({
            pauseNotifications: StatusEffectSchema.optional(),
            pauseActivity: StatusEffectSchema.optional(),
        })
        .optional(),
})

export type UserStatus = z.infer<typeof UserStatusSchema>

// Fields shared by `User` and `WorkspaceUser`. Profile fields
// (`fullName`, `imageId`, avatar URLs) are sourced from Todoist-ID.
export const BaseUserSchema = z.object({
    id: z.number(),
    fullName: z.string(),
    shortName: z.string(),
    firstName: z.string().nullable().optional(),
    timezone: z.string(),
    removed: z.boolean(),
    imageId: z.string().nullable().optional(),
    avatarUrls: z
        .object({
            s35: z.string(),
            s60: z.string(),
            s195: z.string(),
            s640: z.string(),
        })
        .nullable()
        .optional(),
    restricted: z.boolean().nullable().optional(),
    setupPending: z.boolean().nullable().optional(),
    status: UserStatusSchema.nullable().optional(),
})

// User entity from API.
export const UserSchema = BaseUserSchema.extend({
    email: z.email(),
    clientId: z.string().nullable().optional(),
    cometChannel: z.string().nullable().optional(),
    lang: z.string(),
    cometServer: z.string().nullable().optional(),
    token: z.string().nullable().optional(),
    scheduledBanners: z.array(z.string()).nullable().optional(),
})

export type User = z.infer<typeof UserSchema>

// Workspace entity from API. `default_conversation` is a base58 UUIDv7
// string. `avatar_id` is kept (unlike the User rename to `image_id`,
// which is a User-only change per Comms_API_changes.md PR #125).
// `plan` is intentionally `z.string()` — see {@link WORKSPACE_PLANS}.
export const WorkspaceSchema = z.object({
    id: z.number(),
    name: z.string(),
    defaultConversation: z.string().nullable().optional(),
    creator: z.number(),
    created: z.date(),
    avatarId: z.string().nullable().optional(),
    avatarUrls: z
        .object({
            s35: z.string(),
            s60: z.string(),
            s195: z.string(),
            s640: z.string(),
        })
        .nullable()
        .optional(),
    plan: z.string().nullable().optional(),
    /** Largest file `attachments.upload()` accepts in this workspace, in MiB (× 1024²). */
    uploadLimitMb: z.number().nullable().optional(),
})

export type Workspace = z.infer<typeof WorkspaceSchema>

export const ChannelObjectSchema = z.object({
    id: z.string(),
    name: z.string(),
    description: z.string().nullable().optional(),
    creator: z.number(),
    userIds: z.array(z.number()).nullable().optional(),
    color: z.number().nullable().optional(),
    public: z.boolean(),
    workspaceId: z.number(),
    archived: z.boolean(),
    created: z.date(),
    useDefaultRecipients: z.boolean().nullable().optional(),
    defaultGroups: z.array(z.string()).nullable().optional(),
    defaultRecipients: z.array(z.number()).nullable().optional(),
    isFavorited: z.boolean().nullable().optional(),
    /** @deprecated The API always returns `0` here. Read `iconName` instead. */
    icon: z.number().nullable().optional(),
    /**
     * The channel's icon, one of `CHANNEL_ICON_NAMES`, or `null` for the
     * default `#`. A name this SDK doesn't list yet, from a newer API, reads
     * as `null` rather than failing the parse.
     */
    iconName: z.enum(CHANNEL_ICON_NAMES).nullable().optional().catch(null),
    version: z.number(),
    filters: z.record(z.string(), z.string()).nullable().optional(),
})

export function createChannelSchema(linkBaseUrl?: string) {
    return ChannelObjectSchema.transform((data) => ({
        ...data,
        url: getFullCommsURL({ workspaceId: data.workspaceId, channelId: data.id }, linkBaseUrl),
    }))
}

export const ChannelSchema = createChannelSchema()

export type Channel = z.infer<typeof ChannelSchema>

// Thread entity from API. `pinned` (boolean) and `pinnedDate` are both
// surfaced — `pinned` is kept for Zapier/webhook clients.
export const ThreadObjectSchema = z.object({
    id: z.string(),
    title: z.string(),
    content: z.string(),
    creator: z.number(),
    creatorName: z.string().nullable().optional(),
    channelId: z.string(),
    workspaceId: z.number(),
    actions: z.array(z.unknown()).nullable().optional(),
    attachments: z.array(AttachmentSchema).nullable().optional(),
    commentCount: z.number(),
    closed: z.boolean().nullable().optional(),
    directGroupMentions: z.array(z.string()).nullable().optional(),
    directMentions: z.array(z.number()).nullable().optional(),
    groups: z.array(z.string()).nullable().optional(),
    lastEdited: z.date().nullable().optional(),
    lastObjIndex: z.number().nullable().optional(),
    lastUpdated: z.date(),
    mutedUntil: z.date().nullable().optional(),
    participants: z.array(z.number()).nullable().optional(),
    // Backend wire shape only includes `pinned_ts` (epoch seconds or null);
    // response normalization exposes that timestamp as `pinnedDate`.
    pinned: z.boolean().optional(),
    pinnedDate: z.date().nullable().optional(),
    posted: z.date(),
    reactions: ReactionsSchema.nullable().optional(),
    recipients: z.array(z.number()).nullable().optional(),
    responders: z.array(z.number()).nullable().optional(),
    snippet: z.string(),
    snippetCreator: z.number(),
    snippetMaskAvatarUrl: z.string().nullable().optional(),
    snippetMaskPoster: z.string().nullable().optional(),
    systemMessage: SystemMessageSchema,
    toEmails: z.array(z.string()).nullable().optional(),
    isArchived: z.boolean(),
    isSaved: z.boolean().nullable().optional(),
    inInbox: z.boolean().nullable().optional(),
    lastComment: z
        .object({
            id: z.string(),
            content: z.string(),
            creator: z.number(),
            creatorName: z.string(),
            threadId: z.string(),
            channelId: z.string(),
            posted: z.date(),
            systemMessage: SystemMessageSchema,
            attachments: z.array(AttachmentSchema).nullable().optional(),
            reactions: ReactionsSchema.nullable().optional(),
            actions: z.array(z.unknown()).nullable().optional(),
            objIndex: z.number(),
            lastEdited: z.date().nullable().optional(),
            deleted: z.boolean(),
            deletedBy: z.number().nullable().optional(),
            pinnedDate: z.date().nullable().optional(),
            pinnedBy: z.number().nullable().optional(),
            directGroupMentions: z.array(z.string()).nullable().optional(),
            directMentions: z.array(z.number()).nullable().optional(),
            groups: z.array(z.string()).nullable().optional(),
            recipients: z.array(z.number()).nullable().optional(),
            toEmails: z.array(z.string()).nullable().optional(),
            version: z.number(),
            workspaceId: z.number(),
        })
        .nullable()
        .optional(),
})

export function createThreadSchema(linkBaseUrl?: string) {
    return ThreadObjectSchema.transform((data) => ({
        ...data,
        url: getFullCommsURL(
            {
                workspaceId: data.workspaceId,
                channelId: data.channelId,
                threadId: data.id,
            },
            linkBaseUrl,
        ),
    }))
}

export const ThreadSchema = createThreadSchema()

export type Thread = z.infer<typeof ThreadSchema>

// Group entity from API. The broadcast markers `EVERYONE` and
// `EVERYONE_IN_THREAD` can appear in place of a real `id` in group-bearing
// fields on threads/comments/channels.
export const GroupSchema = z.object({
    id: z.string(),
    name: z.string(),
    description: z.string().nullable().optional(),
    workspaceId: z.number(),
    userIds: z.array(z.number()),
    version: z.number(),
})

export type Group = z.infer<typeof GroupSchema>

// Conversation entity from API.
export const ConversationObjectSchema = z.object({
    id: z.string(),
    workspaceId: z.number(),
    userIds: z.array(z.number()),
    messageCount: z.number().nullable().optional(),
    lastObjIndex: z.number(),
    snippet: z.string(),
    snippetCreators: z.array(z.number()),
    lastActive: z.date(),
    mutedUntil: z.date().nullable().optional(),
    archived: z.boolean(),
    created: z.date(),
    creator: z.number(),
    title: z.string().nullable().optional(),
    private: z.boolean().nullable().optional(),
    lastMessage: z
        .object({
            // `id` may be string or number depending on the endpoint; coerced.
            id: z.union([z.string(), z.number()]).transform(String),
            content: z.string(),
            creator: z.number(),
            conversationId: z.string(),
            posted: z.date(),
            systemMessage: SystemMessageSchema,
            attachments: z.array(AttachmentSchema).nullable().optional(),
            reactions: ReactionsSchema.nullable().optional(),
            actions: z.array(z.unknown()).nullable().optional(),
            objIndex: z.number().nullable().optional(),
            lastEdited: z.date().nullable().optional(),
            deleted: z.boolean().nullable().optional(),
            pinnedDate: z.date().nullable().optional(),
            pinnedBy: z.number().nullable().optional(),
            directGroupMentions: z.array(z.string()).nullable().optional(),
            directMentions: z.array(z.number()).nullable().optional(),
            version: z.number().nullable().optional(),
            workspaceId: z.number().nullable().optional(),
        })
        .nullable()
        .optional(),
})

export function createConversationSchema(linkBaseUrl?: string) {
    return ConversationObjectSchema.transform((data) => ({
        ...data,
        url: getFullCommsURL(
            { workspaceId: data.workspaceId, conversationId: data.id },
            linkBaseUrl,
        ),
    }))
}

export const ConversationSchema = createConversationSchema()

export type Conversation = z.infer<typeof ConversationSchema>

export const CommentObjectSchema = z.object({
    id: z.string(),
    content: z.string(),
    creator: z.number(),
    threadId: z.string(),
    workspaceId: z.number(),
    conversationId: z.string().nullable().optional(),
    posted: z.date(),
    lastEdited: z.date().nullable().optional(),
    directMentions: z.array(z.number()).nullable().optional(),
    directGroupMentions: z.array(z.string()).nullable().optional(),
    systemMessage: SystemMessageSchema,
    attachments: z.array(AttachmentSchema).nullable().optional(),
    reactions: ReactionsSchema.nullable().optional(),
    objIndex: z.number().nullable().optional(),
    creatorName: z.string().nullable().optional(),
    channelId: z.string(),
    recipients: z.array(z.number()).nullable().optional(),
    groups: z.array(z.string()).nullable().optional(),
    toEmails: z.array(z.string()).nullable().optional(),
    deleted: z.boolean().nullable().optional(),
    deletedBy: z.number().nullable().optional(),
    pinnedDate: z.date().nullable().optional(),
    pinnedBy: z.number().nullable().optional(),
    version: z.number().nullable().optional(),
    actions: z.array(z.unknown()).nullable().optional(),
})

export function createCommentSchema(linkBaseUrl?: string) {
    return CommentObjectSchema.transform((data) => ({
        ...data,
        url: getFullCommsURL(
            {
                workspaceId: data.workspaceId,
                channelId: data.channelId,
                threadId: data.threadId,
                commentId: data.id,
            },
            linkBaseUrl,
        ),
    }))
}

export const CommentSchema = createCommentSchema()

export type Comment = z.infer<typeof CommentSchema>

export const WorkspaceUserSchema = BaseUserSchema.extend({
    email: z.string().nullable().optional(),
    userType: z.enum(USER_TYPES),
    dateFormat: z.string().nullable().optional(),
    theme: z.number().int().nullable().optional(),
    timeFormat: z.string().nullable().optional(),
    version: z.number(),
})

export type WorkspaceUser = z.infer<typeof WorkspaceUserSchema>

// Reduced user shape the backend substitutes when the viewer may not see a
// user's full profile — the user has been removed from the workspace, or the
// viewer is a guest with no visibility of them. `full_name` / `short_name`
// carry the first name only, and neither `timezone` nor `user_type` is sent,
// so those cannot be modelled on this branch.
export const RestrictedWorkspaceUserSchema = BaseUserSchema.omit({ timezone: true }).extend({
    restricted: z.literal(true),
    version: z.number(),
})

export type RestrictedWorkspaceUser = z.infer<typeof RestrictedWorkspaceUserSchema>

// A workspace user as the current viewer sees them. Endpoints that resolve a
// single user by id or email return either shape, discriminated by
// `restricted`; narrow with {@link isRestrictedWorkspaceUser}. Endpoints that
// list a workspace's own members always return the full shape.
export const VisibleWorkspaceUserSchema = z.union([
    WorkspaceUserSchema,
    RestrictedWorkspaceUserSchema,
])

export type VisibleWorkspaceUser = z.infer<typeof VisibleWorkspaceUserSchema>

/**
 * Narrows a {@link VisibleWorkspaceUser} to the reduced shape, which has no
 * `timezone` and no `userType`.
 *
 * @param user - The user to check.
 * @returns `true` when the viewer only gets the restricted profile.
 *
 * @example
 * ```typescript
 * const user = await api.workspaceUsers.getUserById({ workspaceId: 123, userId: 456 })
 * const zone = isRestrictedWorkspaceUser(user) ? 'UTC' : user.timezone
 * ```
 */
export function isRestrictedWorkspaceUser(
    user: VisibleWorkspaceUser,
): user is RestrictedWorkspaceUser {
    return user.restricted === true
}

// ConversationMessage entity from API. `id` is widened to `string | number`
// (coerced to a string post-parse) because the backend currently emits
// either shape depending on the endpoint; the URL/reaction helpers accept
// both.
export const ConversationMessageObjectSchema = z.object({
    id: z.union([z.string(), z.number()]).transform(String),
    content: z.string(),
    creator: z.number(),
    conversationId: z.string(),
    posted: z.date(),
    systemMessage: SystemMessageSchema,
    attachments: z.array(AttachmentSchema).nullable().optional(),
    reactions: ReactionsSchema.nullable().optional(),
    actions: z.array(z.unknown()).nullable().optional(),
    objIndex: z.number().nullable().optional(),
    lastEdited: z.date().nullable().optional(),
    /** Whether the message was deleted. The API keeps a deleted message, with "-" as its content. */
    deleted: z.boolean().nullable().optional(),
    /**
     * @deprecated Use `deleted`. The API sends `deleted`, never `is_deleted`; this mirrors it.
     */
    isDeleted: z.boolean().nullable().optional(),
    pinnedDate: z.date().nullable().optional(),
    pinnedBy: z.number().nullable().optional(),
    directGroupMentions: z.array(z.string()).nullable().optional(),
    directMentions: z.array(z.number()).nullable().optional(),
    version: z.number().nullable().optional(),
    workspaceId: z.number(),
})

export function createConversationMessageSchema(linkBaseUrl?: string) {
    return ConversationMessageObjectSchema.transform((data) => ({
        ...data,
        // Spread, not assign, so isDeleted stays optional in the inferred type.
        ...(data.isDeleted == null && data.deleted != null ? { isDeleted: data.deleted } : {}),
        url: getFullCommsURL(
            {
                workspaceId: data.workspaceId,
                conversationId: data.conversationId,
                messageId: data.id,
            },
            linkBaseUrl,
        ),
    }))
}

export const ConversationMessageSchema = createConversationMessageSchema()

export type ConversationMessage = z.infer<typeof ConversationMessageSchema>

// InboxThread entity from API - returns full Thread objects with additional inbox metadata.
export function createInboxThreadObjectSchema(linkBaseUrl?: string) {
    return z.object({
        id: z.string(),
        title: z.string(),
        content: z.string(),
        creator: z.number(),
        creatorName: z.string().nullable().optional(),
        channelId: z.string(),
        workspaceId: z.number(),
        actions: z.array(z.unknown()).nullable().optional(),
        attachments: z.array(AttachmentSchema).nullable().optional(),
        commentCount: z.number(),
        directGroupMentions: z.array(z.string()).nullable().optional(),
        directMentions: z.array(z.number()).nullable().optional(),
        groups: z.array(z.string()).nullable().optional(),
        lastEdited: z.date().nullable().optional(),
        lastObjIndex: z.number().nullable().optional(),
        lastUpdated: z.date(),
        mutedUntil: z.date().nullable().optional(),
        participants: z.array(z.number()).nullable().optional(),
        // Backend wire shape only includes `pinned_ts` (epoch seconds or null);
        // response normalization exposes that timestamp as `pinnedDate`.
        pinned: z.boolean().optional(),
        pinnedDate: z.date().nullable().optional(),
        posted: z.date(),
        reactions: ReactionsSchema.nullable().optional(),
        recipients: z.array(z.number()).nullable().optional(),
        snippet: z.string(),
        snippetCreator: z.number(),
        snippetMaskAvatarUrl: z.string().nullable().optional(),
        snippetMaskPoster: z.string().nullable().optional(),
        systemMessage: SystemMessageSchema,
        isArchived: z.boolean(),
        inInbox: z.boolean(),
        isSaved: z.boolean().nullable().optional(),
        closed: z.boolean(),
        responders: z.array(z.number()).nullable().optional(),
        lastComment: createCommentSchema(linkBaseUrl).nullable().optional(),
        toEmails: z.array(z.string()).nullable().optional(),
        version: z.number().nullable().optional(),
    })
}

export function createInboxThreadSchema(linkBaseUrl?: string) {
    return createInboxThreadObjectSchema(linkBaseUrl).transform((data) => ({
        ...data,
        url: getFullCommsURL(
            {
                workspaceId: data.workspaceId,
                channelId: data.channelId,
                threadId: data.id,
            },
            linkBaseUrl,
        ),
    }))
}

export const InboxThreadSchema = createInboxThreadSchema()

export type InboxThread = z.infer<typeof InboxThreadSchema>

// UnreadThread entity from API - simplified thread reference.
export const UnreadThreadSchema = z.object({
    threadId: z.string(),
    channelId: z.string(),
    objIndex: z.number(),
    directMention: z.boolean(),
})

export type UnreadThread = z.infer<typeof UnreadThreadSchema>

// UnreadConversation entity from API - simplified conversation reference.
export const UnreadConversationSchema = z.object({
    conversationId: z.string(),
    objIndex: z.number(),
    directMention: z.boolean(),
})

export type UnreadConversation = z.infer<typeof UnreadConversationSchema>

// SearchResult entity from API.
// The API emits 'thread' and 'conversation' results: a match inside a
// comment is returned as a 'thread' result with `commentId` set, and a match inside a
// message as a 'conversation' result with `messageId` set.
const searchResultBaseShape = {
    /**
     * Opaque search-result key in the form `thread_<threadId>` or
     * `conversation_<conversationId>`. Unique per result; not a Comms object id — use
     * `threadId`, `conversationId`, `commentId`, or `messageId` to reference objects.
     */
    id: z.string(),
    /**
     * Text of the match. The API can send `null` for a result with no snippet text;
     * that arrives here as an empty string, so one such result doesn't fail the page.
     */
    snippet: z
        .string()
        .nullable()
        .transform((snippet) => snippet ?? ''),
    snippetCreatorId: z.number(),
    snippetLastUpdated: z.date(),
    channelId: z.string().nullable().optional(),
    channelName: z.string().nullable().optional(),
    channelColor: z.number().nullable().optional(),
    title: z.string().nullable().optional(),
    closed: z.boolean().nullable().optional(),
}

export const SEARCH_RESULT_TYPES = ['thread', 'conversation'] as const
export type SearchResultType = (typeof SEARCH_RESULT_TYPES)[number]

export const ThreadSearchResultSchema = z.object({
    ...searchResultBaseShape,
    type: z.literal('thread'),
    /** The owning thread id. */
    threadId: z.string(),
    /** The matched comment id, set when the match is a comment. */
    commentId: z.string().nullable().optional(),
})
export type ThreadSearchResult = z.infer<typeof ThreadSearchResultSchema>

export const ConversationSearchResultSchema = z.object({
    ...searchResultBaseShape,
    type: z.literal('conversation'),
    /** The owning conversation id. */
    conversationId: z.string(),
    /** The matched message id. Absent when the match is the conversation's title. */
    messageId: z.union([z.string(), z.number()]).transform(String).nullable().optional(),
    /** The conversation's members. */
    userIds: z.array(z.number()).optional(),
})
export type ConversationSearchResult = z.infer<typeof ConversationSearchResultSchema>

export const SearchResultSchema = z.discriminatedUnion('type', [
    ThreadSearchResultSchema,
    ConversationSearchResultSchema,
])

export type SearchResult = z.infer<typeof SearchResultSchema>

// Search response shapes.
export type SearchResponse = {
    items: SearchResult[]
    nextCursorMark?: string
    hasMore: boolean
    isPlanRestricted: boolean
}

export type SearchThreadResponse = {
    commentIds: string[]
}

export type SearchConversationResponse = {
    messageIds: number[]
}

// Reactions.
export type ReactionObject = Record<string, number[]> | null

// Drafts.

/**
 * What an unsent draft becomes once it is posted: a new `thread` in a
 * channel, a `comment` (a reply) on a thread, or a `message` in a
 * conversation.
 */
export const DRAFT_KINDS = ['thread', 'comment', 'message'] as const
export type DraftKind = (typeof DRAFT_KINDS)[number]

/**
 * One of the current user's unsent drafts. Drafts are private to their
 * author. A draft has no id of its own: its `kind` and target address it, and
 * the user has at most one draft per target.
 *
 * - `thread`: `threadId` is the id the thread gets when it is posted, and
 *   `channelId` is set.
 * - `comment`: `threadId` is the thread replied to, and `channelId` is set.
 * - `message`: `conversationId` is set.
 *
 * `version` goes up by one with every save and discard. Send it back as
 * `baseVersion` on the next write, and as `draftVersion` when posting it.
 */
export const DraftSchema = z.object({
    workspaceId: z.number(),
    kind: z.enum(DRAFT_KINDS),
    threadId: z.string().nullable(),
    channelId: z.string().nullable(),
    conversationId: z.string().nullable(),
    title: z.string().nullable(),
    content: z.string(),
    /** User IDs to notify, or one of `GROUP_ID_MARKERS` for a broadcast. */
    recipients: z.union([z.array(z.number()), z.enum(GROUP_ID_MARKERS)]),
    groups: z.array(z.string()),
    directMentions: z.array(z.number()),
    directGroupMentions: z.array(z.string()),
    attachments: z.array(AttachmentSchema),
    taskLinks: z.array(z.string()),
    isClosingThread: z.boolean(),
    madeToConclude: z.boolean(),
    version: z.number().int(),
    created: z.date(),
    /** Changes on every write. */
    updated: z.date(),
    /** Changes only when the title, content, attachments or task links change. */
    edited: z.date(),
    /**
     * Always `false` on a live draft. The API leaves it out; the SDK sets it,
     * so a {@link SaveDraftResponse} can be told apart by `deleted`.
     */
    deleted: z.literal(false).default(false),
})

export type Draft = z.infer<typeof DraftSchema>

/**
 * What is left of a draft once it was discarded: its `kind`, target and
 * `version`, with no text. Send `version` as `baseVersion` on the next write.
 * `version` is `0` when no draft was ever stored on the target.
 */
export const DraftTombstoneSchema = z.object({
    workspaceId: z.number(),
    kind: z.enum(DRAFT_KINDS),
    threadId: z.string().nullable(),
    conversationId: z.string().nullable(),
    version: z.number().int(),
    deleted: z.literal(true),
})

export type DraftTombstone = z.infer<typeof DraftTombstoneSchema>

/**
 * The answer to a draft write: the stored draft (`deleted: false`), or the
 * tombstone (`deleted: true`) when the write left it with no title, text,
 * attachments or task links, so the API discarded it.
 */
export const SaveDraftResponseSchema = z.union([DraftTombstoneSchema, DraftSchema])

export type SaveDraftResponse = z.infer<typeof SaveDraftResponseSchema>

/**
 * The answer to a draft discard: the tombstone's `version`, `0` when no draft
 * was ever stored on the target. Send it as `baseVersion` on the next write.
 */
export const RemoveDraftResponseSchema = z.object({
    version: z.number().int(),
    deleted: z.literal(true),
})

export type RemoveDraftResponse = z.infer<typeof RemoveDraftResponseSchema>
