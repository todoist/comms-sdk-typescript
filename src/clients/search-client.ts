import { ENDPOINT_SEARCH } from '../consts/endpoints'
import { request } from '../transport/http-client'
import {
    type SearchConversationResponse,
    type SearchResponse,
    SearchResultSchema,
    type SearchThreadResponse,
} from '../types/entities'
import type { SearchArgs, SearchConversationArgs, SearchThreadArgs } from '../types/requests'
import { BaseClient, type ClientConfig } from './base-client'
import { UsersClient } from './users-client'

const SECONDS_PER_DAY = 86_400

/** Returns the Unix time in seconds at the start of a `YYYY-MM-DD` day in UTC. */
function utcDayStart(name: string, date: string): number {
    const milliseconds = Date.parse(`${date}T00:00:00Z`)
    const isCalendarDate =
        /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        !Number.isNaN(milliseconds) &&
        new Date(milliseconds).toISOString().startsWith(date)
    if (!isCalendarDate) {
        throw new Error(`${name} must be a YYYY-MM-DD date, got "${date}"`)
    }
    return milliseconds / 1000
}

/**
 * Client for interacting with Comms search endpoints.
 */
export class SearchClient extends BaseClient {
    private readonly users: UsersClient
    private sessionUserId?: Promise<number>

    constructor(config: ClientConfig) {
        super(config)
        this.users = new UsersClient(config)
    }

    private getSessionUserId(): Promise<number> {
        this.sessionUserId ??= this.users.getSessionUser().then(
            (user) => user.id,
            (error: unknown) => {
                this.sessionUserId = undefined
                throw error
            },
        )
        return this.sessionUserId
    }

    /**
     * Searches across all threads and conversations in a workspace.
     *
     * @param args - The arguments for searching.
     * @param args.query - The search query string. Optional when `mentionSelf: true` is set; required otherwise.
     * @param args.workspaceId - The workspace ID to search in.
     * @param args.type - Optional result type. `conversations` matches group chat titles, and its results have no `messageId`. When omitted, results are threads, comments, and messages.
     * @param args.channelIds - Optional array of channel IDs to filter by.
     * @param args.authorIds - Optional array of author user IDs to filter by.
     * @param args.mentionSelf - Optional flag to filter by mentions of the current user. When true, `query` may be omitted. The client's first such call adds a request for the session user.
     * @param args.dateFrom - Optional start date for filtering (YYYY-MM-DD, inclusive, UTC).
     * @param args.dateTo - Optional end date for filtering (YYYY-MM-DD, inclusive, UTC).
     * @param args.sort - Optional result order. The API defaults to `relevance`.
     * @param args.limit - Optional limit on number of results returned.
     * @param args.cursor - Optional cursor for pagination.
     * @returns Search results with pagination.
     *
     * @example
     * ```typescript
     * const results = await api.search.search({
     *   query: 'important meeting',
     *   workspaceId: 123,
     * })
     * ```
     */
    async search(args: SearchArgs): Promise<SearchResponse> {
        const params: Record<string, unknown> = { workspace_id: args.workspaceId }
        if (args.query !== undefined) params.query = args.query
        if (args.type) params.type = args.type
        if (args.sort) params.sort = args.sort
        if (args.channelIds) params.channel_ids = args.channelIds
        if (args.authorIds) params.author_ids = args.authorIds
        if (args.dateFrom) params.after_ts = utcDayStart('dateFrom', args.dateFrom)
        if (args.dateTo) params.before_ts = utcDayStart('dateTo', args.dateTo) + SECONDS_PER_DAY - 1
        if (args.mentionSelf) {
            params.query = args.query ?? ''
            params.to_user_id = await this.getSessionUserId()
        }
        if (args.limit) params.limit = args.limit
        if (args.cursor) params.cursor_mark = args.cursor

        return request<SearchResponse>({
            httpMethod: 'GET',
            baseUri: this.getBaseUri(),
            relativePath: ENDPOINT_SEARCH,
            apiToken: this.apiToken,
            payload: params,
            headers: this.headers,
            customFetch: this.customFetch,
        }).then((response) => ({
            ...response.data,
            items: response.data.items.map((result) => SearchResultSchema.parse(result)),
        }))
    }

    /**
     * Searches within comments of a specific thread.
     *
     * @param args - The arguments for searching within a thread.
     * @param args.query - The search query string.
     * @param args.threadId - The thread ID to search in.
     * @param args.limit - Optional limit on number of results returned.
     * @param args.cursor - Optional cursor for pagination.
     * @returns Comment IDs that match the search query.
     *
     * @example
     * ```typescript
     * const results = await api.search.searchThread({
     *   query: 'deadline',
     *   threadId: '7YpL3oZ4kZ9vP7Q1tR2sX3z',
     * })
     * ```
     */
    searchThread(args: SearchThreadArgs): Promise<SearchThreadResponse> {
        const params: Record<string, unknown> = {
            query: args.query,
            thread_id: args.threadId,
        }
        if (args.limit) params.limit = args.limit
        if (args.cursor) params.cursor = args.cursor

        return request<SearchThreadResponse>({
            httpMethod: 'GET',
            baseUri: this.getBaseUri(),
            relativePath: `${ENDPOINT_SEARCH}/thread`,
            apiToken: this.apiToken,
            payload: params,
            headers: this.headers,
            customFetch: this.customFetch,
        }).then((response) => response.data)
    }

    /**
     * Searches within messages of a specific conversation.
     *
     * @param args - The arguments for searching within a conversation.
     * @param args.query - The search query string.
     * @param args.conversationId - The conversation ID to search in.
     * @param args.limit - Optional limit on number of results returned.
     * @param args.cursor - Optional cursor for pagination.
     * @returns Message IDs that match the search query.
     *
     * @example
     * ```typescript
     * const results = await api.search.searchConversation({
     *   query: 'budget',
     *   conversationId: '7YpL3oZ4kZ9vP7Q1tR2sX42',
     * })
     * ```
     */
    searchConversation(args: SearchConversationArgs): Promise<SearchConversationResponse> {
        const params: Record<string, unknown> = {
            query: args.query,
            conversation_id: args.conversationId,
        }
        if (args.limit) params.limit = args.limit
        if (args.cursor) params.cursor = args.cursor

        return request<SearchConversationResponse>({
            httpMethod: 'GET',
            baseUri: this.getBaseUri(),
            relativePath: `${ENDPOINT_SEARCH}/conversation`,
            apiToken: this.apiToken,
            payload: params,
            headers: this.headers,
            customFetch: this.customFetch,
        }).then((response) => response.data)
    }
}
