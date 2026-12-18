import { z } from 'zod'
import { type Attachment, RequestAttachmentSchema } from './entities'
import { CHANNEL_ICON_NAMES, GROUP_ID_MARKERS, NOTIFY_AUDIENCES } from './enums'

/**
 * Create-side requests require an `id` on the wire. The SDK clients accept
 * `id` as optional and auto-generate one via
 * {@link import('../utils/uuidv7').generateId} when the caller doesn't pass
 * one — callers can still mint their own ID locally (e.g. for optimistic
 * UI) and have it stick.
 */

export const CreateChannelArgsSchema = z.object({
    workspaceId: z.number(),
    name: z.string(),
    id: z.string().optional(),
    userIds: z.array(z.number()).nullable().optional(),
    color: z.number().nullable().optional(),
    public: z.boolean().nullable().optional(),
    description: z.string().nullable().optional(),
    useDefaultRecipients: z.boolean().nullable().optional(),
    defaultGroups: z.array(z.string()).nullable().optional(),
    defaultRecipients: z.array(z.number()).nullable().optional(),
    isFavorited: z.boolean().nullable().optional(),
    /** @deprecated The API ignores this. Set `iconName` instead. */
    icon: z.number().nullable().optional(),
    /** One of `CHANNEL_ICON_NAMES`, or `null` for the default `#`. */
    iconName: z.enum(CHANNEL_ICON_NAMES).nullable().optional(),
})

export type CreateChannelArgs = z.infer<typeof CreateChannelArgsSchema>

export const UpdateChannelArgsSchema = z.object({
    id: z.string(),
    name: z.string().optional(),
    color: z.number().nullable().optional(),
    public: z.boolean().nullable().optional(),
    description: z.string().nullable().optional(),
    useDefaultRecipients: z.boolean().nullable().optional(),
    defaultGroups: z.array(z.string()).nullable().optional(),
    defaultRecipients: z.array(z.number()).nullable().optional(),
    isFavorited: z.boolean().nullable().optional(),
    /** @deprecated The API ignores this. Set `iconName` instead. */
    icon: z.number().nullable().optional(),
    /** One of `CHANNEL_ICON_NAMES`, or `null` to reset to the default `#`. */
    iconName: z.enum(CHANNEL_ICON_NAMES).nullable().optional(),
})

export type UpdateChannelArgs = z.infer<typeof UpdateChannelArgsSchema>

export const CreateThreadArgsSchema = z.object({
    channelId: z.string(),
    content: z.string(),
    title: z.string().nullable().optional(),
    id: z.string().optional(),
    recipients: z.array(z.number()).nullable().optional(),
    groups: z.array(z.string()).nullable().optional(),
    notifyAudience: z.enum(NOTIFY_AUDIENCES).nullable().optional(),
    attachments: z.array(RequestAttachmentSchema).nullable().optional(),
    /**
     * The `version` of the poster's draft for this target. The post discards
     * that draft in the same transaction, if it is still at this version.
     */
    draftVersion: z.number().int().positive().optional(),
})

export type CreateThreadArgs = z.infer<typeof CreateThreadArgsSchema>

export const UpdateThreadArgsSchema = z.object({
    id: z.string(),
    title: z.string().nullable().optional(),
    content: z.string().nullable().optional(),
    silent: z.boolean().optional(),
})

export type UpdateThreadArgs = z.infer<typeof UpdateThreadArgsSchema>

export const CreateCommentArgsSchema = z.object({
    threadId: z.string(),
    content: z.string(),
    id: z.string().optional(),
    clientRequestId: z.string().optional(),
    attachments: z.array(RequestAttachmentSchema).nullable().optional(),
    actions: z.unknown().nullable().optional(),
    recipients: z.array(z.number()).nullable().optional(),
    groups: z.array(z.string()).nullable().optional(),
    directMentions: z.array(z.number()).nullable().optional(),
    directGroupMentions: z.array(z.string()).nullable().optional(),
    notifyAudience: z.enum(NOTIFY_AUDIENCES).nullable().optional(),
    /**
     * The `version` of the poster's draft for this target. The post discards
     * that draft in the same transaction, if it is still at this version.
     */
    draftVersion: z.number().int().positive().optional(),
})

export type CreateCommentArgs = z.infer<typeof CreateCommentArgsSchema>

export const UpdateCommentArgsSchema = z.object({
    id: z.string(),
    content: z.string(),
})

export type UpdateCommentArgs = z.infer<typeof UpdateCommentArgsSchema>

export const CreateConversationArgsSchema = z.object({
    workspaceId: z.number(),
    recipients: z.array(z.number()),
    id: z.string().optional(),
    title: z.string().nullable().optional(),
})

export type CreateConversationArgs = z.infer<typeof CreateConversationArgsSchema>

export const CreateMessageArgsSchema = z
    .object({
        conversationId: z.string().nullable().optional(),
        threadId: z.string().nullable().optional(),
        content: z.string(),
        id: z.string().optional(),
        attachments: z.array(RequestAttachmentSchema).nullable().optional(),
    })
    .refine(
        (data) => {
            return (
                (data.conversationId && !data.threadId) || (!data.conversationId && data.threadId)
            )
        },
        {
            message: 'Exactly one of conversationId or threadId must be provided',
        },
    )

export type CreateMessageArgs = z.infer<typeof CreateMessageArgsSchema>

export const GetChannelsArgsSchema = z.object({
    workspaceId: z.number(),
    archived: z.boolean().nullable().optional(),
})

export type GetChannelsArgs = z.infer<typeof GetChannelsArgsSchema>

export const GetThreadsArgsSchema = z.object({
    workspaceId: z.number(),
    channelId: z.string().nullable().optional(),
    archived: z.boolean().nullable().optional(),
    newerThan: z.date().nullable().optional(),
    olderThan: z.date().nullable().optional(),
    limit: z.number().nullable().optional(),
})

export type GetThreadsArgs = z.infer<typeof GetThreadsArgsSchema>

export const GetCommentsArgsSchema = z.object({
    threadId: z.string(),
    newerThan: z.date().nullable().optional(),
    olderThan: z.date().nullable().optional(),
    limit: z.number().nullable().optional(),
})

export type GetCommentsArgs = z.infer<typeof GetCommentsArgsSchema>

export const GetConversationsArgsSchema = z.object({
    workspaceId: z.number(),
    archived: z.boolean().nullable().optional(),
    olderThan: z.date().nullable().optional(),
    beforeId: z.string().nullable().optional(),
    limit: z.number().nullable().optional(),
})

export type GetConversationsArgs = z.infer<typeof GetConversationsArgsSchema>

export const GetOrCreateConversationArgsSchema = z.object({
    workspaceId: z.number(),
    userIds: z.array(z.number()),
    id: z.string().optional(),
})

export type GetOrCreateConversationArgs = z.infer<typeof GetOrCreateConversationArgsSchema>

// Users. `password`/`current_password` are wired through Todoist-ID;
// profile fields (full_name, image, etc.) round-trip through
// `/users/update` here.
export type UpdateUserArgs = {
    name?: string
    password?: string
    timezone?: string
    lang?: string
    dateFormat?: string
    timeFormat?: string
    /** Theme ID (0-12). String aliases like `'dark'` are also accepted. */
    theme?: number | string
}

type StatusEffectArgs = { scope?: { mode?: 'all' } }

/**
 * Only supplied fields change. Null removes optional fields and effects. A
 * status needs a message, an emoji or both, so the API rejects a call that
 * would leave it with neither.
 */
export type SetStatusArgs = {
    /** 1 to 80 characters once trimmed. Null removes it, omission preserves it. */
    message?: string | null
    emoji?: string | null
    /** Must be in the future; null removes expiry, omission preserves it. Dates are sent as ISO strings. */
    activeUntil?: Date | string | null
    /** Supplied effects are merged; null clears all effects, omission or {} preserves them. */
    effects?: {
        /** Holds back Comms notifications. Null removes it; {} preserves its configuration or enables it with defaults. */
        pauseNotifications?: StatusEffectArgs | null
        /** Pauses Todoist Karma and streaks. Null removes it; {} preserves its configuration or enables it with defaults. */
        pauseActivity?: StatusEffectArgs | null
    } | null
}

// Search
export const SEARCH_TYPES = ['threads', 'messages', 'conversations', 'all'] as const
export type SearchType = (typeof SEARCH_TYPES)[number]

type SearchArgsCommon = {
    workspaceId: number
    type?: SearchType
    channelIds?: string[]
    authorIds?: number[]
    dateFrom?: string
    dateTo?: string
    limit?: number
    cursor?: string
}

export type SearchArgs =
    | (SearchArgsCommon & { query: string; mentionSelf?: boolean })
    | (SearchArgsCommon & { query?: string; mentionSelf: true })

export type SearchThreadArgs = {
    query: string
    threadId: string
    limit?: number
    cursor?: string
}

export type SearchConversationArgs = {
    query: string
    conversationId: string
    limit?: number
    cursor?: string
}

// Conversation Messages
export type GetConversationMessagesArgs = {
    conversationId: string
    newerThan?: Date
    olderThan?: Date
    limit?: number
    cursor?: string
}

export type CreateConversationMessageArgs = {
    conversationId: string
    content: string
    /** Caller-supplied ID. Auto-generated if omitted. */
    id?: string
    attachments?: Attachment[]
    actions?: unknown[]
    directMentions?: number[]
    directGroupMentions?: string[]
    notify?: boolean
    /**
     * The `version` of the poster's draft for this conversation. The post
     * discards that draft in the same transaction, if it is still at this
     * version.
     */
    draftVersion?: number
}

export type UpdateConversationMessageArgs = {
    id: string
    content: string
    attachments?: Attachment[]
    actions?: unknown[]
    directMentions?: number[]
    directGroupMentions?: string[]
}

// Inbox
export const ARCHIVE_FILTER_VALUES = ['active', 'archived', 'all'] as const
export type ArchiveFilter = (typeof ARCHIVE_FILTER_VALUES)[number]

export type GetInboxArgs = {
    workspaceId: number
    newerThan?: Date
    /**
     * Threads last updated at or before this time, to the second. To page, pass
     * the oldest `lastUpdated` seen so far, and in `excludeThreadIds` every
     * thread already returned that was last updated in that same second, from
     * any earlier page, not only the last one.
     */
    olderThan?: Date
    limit?: number
    /** @deprecated The API ignores it. Page with `olderThan` and `excludeThreadIds`. */
    cursor?: string
    archiveFilter?: ArchiveFilter
    /** Threads to leave out, applied before `limit`. The API takes at most 500. */
    excludeThreadIds?: string[]
    /** Only unread threads, applied before `limit`. */
    onlyUnread?: boolean
    /** `true` for only threads that mention the viewer directly, `false` for only the others. */
    onlyDirectMentions?: boolean
}

export type ArchiveAllArgs = {
    workspaceId: number
    channelIds?: string[]
    olderThan?: Date
}

// Reactions.
export type AddReactionArgs = {
    threadId?: string
    commentId?: string
    messageId?: string
    reaction: string
}

export type RemoveReactionArgs = {
    threadId?: string
    commentId?: string
    messageId?: string
    reaction: string
}

export type GetReactionsArgs = {
    threadId?: string
    commentId?: string
    messageId?: string
}

// Hooks
export const NON_MESSAGE_HOOK_EVENTS = [
    'workspace_added',
    'workspace_updated',
    'workspace_deleted',
    'workspace_user_added',
    'workspace_user_updated',
    'workspace_user_removed',
    'channel_added',
    'channel_updated',
    'channel_deleted',
    'channel_user_added',
    'channel_user_removed',
    'thread_added',
    'thread_updated',
    'thread_deleted',
    'comment_added',
    'comment_updated',
    'comment_deleted',
    'group_added',
    'group_updated',
    'group_deleted',
    'group_user_added',
    'group_user_removed',
] as const
export type NonMessageHookEvent = (typeof NON_MESSAGE_HOOK_EVENTS)[number]

export const MESSAGE_HOOK_EVENTS = ['message_added', 'message_updated'] as const
export type MessageHookEvent = (typeof MESSAGE_HOOK_EVENTS)[number]

export const HOOK_EVENTS = [...NON_MESSAGE_HOOK_EVENTS, ...MESSAGE_HOOK_EVENTS] as const
export type HookEvent = (typeof HOOK_EVENTS)[number]

export const NonMessageHookEventSchema = z.enum(NON_MESSAGE_HOOK_EVENTS)
export const MessageHookEventSchema = z.enum(MESSAGE_HOOK_EVENTS)
export const HookEventSchema = z.enum(HOOK_EVENTS)

export const HookTargetUrlSchema = z
    .url()
    .max(150)
    .refine(
        (value) => {
            try {
                return new URL(value).protocol === 'https:'
            } catch {
                return false
            }
        },
        { message: 'URL must use HTTPS' },
    )

export const SubscribeHookArgsBaseSchema = z.object({
    targetUrl: HookTargetUrlSchema,
    workspaceId: z.number().nullable().optional(),
    channelId: z.string().nullable().optional(),
    threadId: z.string().nullable().optional(),
})

export const SubscribeNonMessageHookArgsSchema = SubscribeHookArgsBaseSchema.extend({
    event: NonMessageHookEventSchema,
    conversationId: z.never().optional(),
})

export const SubscribeMessageHookArgsSchema = SubscribeHookArgsBaseSchema.extend({
    event: MessageHookEventSchema,
    conversationId: z.string().nullable().optional(),
})

export const SubscribeHookArgsSchema = z.union([
    SubscribeNonMessageHookArgsSchema,
    SubscribeMessageHookArgsSchema,
])

export type SubscribeHookArgs = z.infer<typeof SubscribeHookArgsSchema>

export const UnsubscribeHookArgsSchema = z.object({
    targetUrl: HookTargetUrlSchema,
})

export type UnsubscribeHookArgs = z.infer<typeof UnsubscribeHookArgsSchema>

// Channels
export type AddChannelUserArgs = {
    id: string
    userId: number
}

export type AddChannelUsersArgs = {
    id: string
    userIds: number[]
}

export type RemoveChannelUserArgs = {
    id: string
    userId: number
}

export type RemoveChannelUsersArgs = {
    id: string
    userIds: number[]
}

// Threads
export const THREAD_ACTIONS = ['close', 'reopen'] as const
export type ThreadAction = (typeof THREAD_ACTIONS)[number]

/**
 * Shared shape for endpoints that post a comment as part of a thread action
 * (close, reopen). Identical to {@link CreateCommentArgs} except the target
 * is identified by `id` (the thread ID) instead of `threadId`.
 */
type ThreadActionCommentArgs = Omit<CreateCommentArgs, 'threadId'> & { id: string }

export type CloseThreadArgs = ThreadActionCommentArgs

export type ReopenThreadArgs = ThreadActionCommentArgs

export type MoveThreadToChannelArgs = {
    id: string
    toChannel: string
}

export type MarkThreadReadArgs = {
    id: string
    objIndex: number
}

export type MarkThreadUnreadArgs = {
    id: string
    objIndex: number
}

export type MarkThreadUnreadForOthersArgs = {
    id: string
    objIndex: number
}

export type MuteThreadArgs = {
    id: string
    minutes: number
}

// Comments
export type MarkCommentPositionArgs = {
    threadId: string
    commentId: string
}

// Conversations
export type UpdateConversationArgs = {
    id: string
    title: string
    archived?: boolean
    silent?: boolean
}

export type AddConversationUserArgs = {
    id: string
    userId: number
}

export type AddConversationUsersArgs = {
    id: string
    userIds: number[]
}

export type RemoveConversationUserArgs = {
    id: string
    userId: number
}

export type RemoveConversationUsersArgs = {
    id: string
    userIds: number[]
}

export type MuteConversationArgs = {
    id: string
    minutes: number
}

// Groups. The broadcast markers `EVERYONE` / `EVERYONE_IN_THREAD` are not
// addressable through these endpoints — they only appear in group-bearing
// fields on threads/comments/channels.
export type AddGroupUserArgs = {
    id: string
    workspaceId: number
    userId: number
}

export type AddGroupUsersArgs = {
    id: string
    workspaceId: number
    userIds: number[]
}

export type RemoveGroupUserArgs = {
    id: string
    workspaceId: number
    userId: number
}

export type RemoveGroupUsersArgs = {
    id: string
    workspaceId: number
    userIds: number[]
}

// Workspace Users
export type GetWorkspaceUsersArgs = {
    workspaceId: number
    archived?: boolean
    /**
     * Include users who have been removed from the workspace. Defaults to `false`.
     * The Comms API always returns removed users, so the SDK filters them client-side.
     */
    includeRemoved?: boolean
}

export type GetUserByIdArgs = {
    workspaceId: number
    userId: number
}

export type GetUsersByIdsArgs = {
    workspaceId: number
    userIds: number[]
}

export type GetUserByEmailArgs = {
    workspaceId: number
    email: string
}

export type GetUserInfoArgs = {
    workspaceId: number
    userId: number
}

export type GetUserLocalTimeArgs = {
    workspaceId: number
    userId: number
}

// Attachments
type UploadAttachmentCommonArgs = {
    /** The workspace the file belongs to. Its plan sets the largest file it accepts. */
    workspaceId: number
    /** MIME type. Defaults to the `Blob`'s type or one inferred from the file extension. */
    contentType?: string
    /** Attachment ID to use. A random ID is generated when omitted. */
    attachmentId?: string
}

/**
 * Arguments for `attachments.upload`. A discriminated union on `file` enforces, at
 * compile time, that raw `Uint8Array` bytes are accompanied by a `fileName` (there is
 * no name to infer), while a `Blob`/`File` may omit it.
 */
export type UploadAttachmentArgs = UploadAttachmentCommonArgs &
    (
        | {
              /** The file to upload — a `Blob`/`File` (browser, or any runtime with a global `Blob`). */
              file: Blob
              /** File name. Inferred from the `File.name` when omitted. */
              fileName?: string
          }
        | {
              /** Raw bytes to upload. A Node `Buffer` is a `Uint8Array`, so `await readFile(path)` works directly. */
              file: Uint8Array
              /** File name. Required for raw bytes — there is no name to infer. */
              fileName: string
          }
    )

// Drafts

/**
 * Which draft: its `kind` and target. `threadId` is the future thread's id
 * for a `thread` draft and the thread replied to for a `comment` draft.
 */
export const DraftTargetSchema = z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('thread'), threadId: z.string() }),
    z.object({ kind: z.literal('comment'), threadId: z.string() }),
    z.object({ kind: z.literal('message'), conversationId: z.string() }),
])

export type DraftTarget = z.infer<typeof DraftTargetSchema>

/** Every draft in the workspace, or with a target, at most that one. */
export type GetDraftsArgs = { workspaceId: number } & (DraftTarget | { kind?: never })

/**
 * The fields a draft stores. Leave a field out to keep what is stored: the
 * same draft can be edited in the Comms apps, and sending a default such as
 * `[]` would erase what they saved there.
 */
const draftFieldsShape = {
    workspaceId: z.number(),
    /**
     * The `version` the caller last read, or `0` to create. The write fails
     * with a 409 ({@link import('./errors').isDraftConflict}) when the stored
     * draft is at another version, or when a create finds a live draft.
     */
    baseVersion: z.number().int().nonnegative(),
    /** A new thread's title. `null` clears it. */
    title: z.string().nullable().optional(),
    content: z.string().optional(),
    /** User IDs to notify, or one of `GROUP_ID_MARKERS` for a broadcast. */
    recipients: z.union([z.array(z.number()), z.enum(GROUP_ID_MARKERS)]).optional(),
    groups: z.array(z.string()).optional(),
    directMentions: z.array(z.number()).optional(),
    directGroupMentions: z.array(z.string()).optional(),
    attachments: z.array(RequestAttachmentSchema).optional(),
    taskLinks: z.array(z.string()).optional(),
    isClosingThread: z.boolean().optional(),
    madeToConclude: z.boolean().optional(),
}

export const UpdateDraftArgsSchema = z.discriminatedUnion('kind', [
    z.object({
        ...draftFieldsShape,
        kind: z.literal('thread'),
        /** The id the thread gets when posted. Mint one with `generateId()`. */
        threadId: z.string(),
        /** The channel to post in. Required on create, and can't be cleared. */
        channelId: z.string().optional(),
    }),
    z.object({ ...draftFieldsShape, kind: z.literal('comment'), threadId: z.string() }),
    z.object({ ...draftFieldsShape, kind: z.literal('message'), conversationId: z.string() }),
])

export type UpdateDraftArgs = z.infer<typeof UpdateDraftArgsSchema>

export type RemoveDraftArgs = {
    workspaceId: number
    /** The `version` the caller last read. A newer stored draft fails with a 409. */
    baseVersion: number
} & DraftTarget
