import { fromCustomFetch, getDefaultFetch, withTimeout, type Fetch } from '@todoist/sdk-core'
import { CommsRequestError } from '../types/errors'
import type { CustomFetch, HttpResponse } from '../types/http'
import { camelCaseKeys } from '../utils/case-conversion'
import { transformTimestamps } from '../utils/timestamp-conversion'

/**
 * The fetch requests go through when the client has no `customFetch`:
 * sdk-core's default. On Node it is undici's own `fetch`, which offers HTTP/2,
 * honours the `HTTP_PROXY`, `HTTPS_PROXY` and `NO_PROXY` environment variables
 * and decodes compressed bodies. Elsewhere it is the global `fetch`. Idle
 * connections stay open for the next request until `CommsApi.close()`.
 */
const defaultFetch = getDefaultFetch()

/** The fetch a request goes through: the client's `customFetch`, or the default one. */
function resolveFetch(customFetch: CustomFetch | undefined): Fetch {
    return customFetch ? fromCustomFetch(customFetch) : defaultFetch
}

function headersToObject(headers: Headers): Record<string, string> {
    const result: Record<string, string> = {}
    headers.forEach((value, key) => {
        result[key] = value
    })
    return result
}

export async function fetchWithRetry<T>(
    url: string,
    options: RequestInit & { timeout?: number; ignoreResponseBody?: boolean },
    maxRetries: number = 3,
    customFetch?: CustomFetch,
): Promise<HttpResponse<T>> {
    // Each attempt gets its own timeout, which covers reading the body too.
    const send = withTimeout(resolveFetch(customFetch))
    const { ignoreResponseBody, ...init } = options
    let lastError: Error | undefined
    let attempt = 0

    for (; attempt <= maxRetries; attempt++) {
        try {
            const response = await send(url, init)

            if (ignoreResponseBody && response.ok) {
                // Release the connection without reading the body. The cancel isn't
                // awaited, so it can neither delay the result nor trigger a retry. A
                // customFetch response has no stream and is left unread.
                response.body?.cancel().catch(() => undefined)

                return {
                    data: undefined as T,
                    status: response.status,
                    headers: headersToObject(response.headers),
                }
            }

            const responseText = await response.text()
            let responseData: T

            try {
                responseData = responseText ? (JSON.parse(responseText) as T) : (undefined as T)
            } catch {
                responseData = responseText as T
            }

            if (!response.ok) {
                throw new CommsRequestError(`Request failed with status ${response.status}`, {
                    httpStatusCode: response.status,
                    responseData,
                    headers: response.headers,
                })
            }

            const camelCased = camelCaseKeys(responseData)
            const transformed = transformTimestamps(camelCased)

            return {
                data: transformed as T,
                status: response.status,
                headers: headersToObject(response.headers),
            }
        } catch (error) {
            lastError = error instanceof Error ? error : new Error('Unknown error')

            if (attempt < maxRetries && isNetworkError(lastError)) {
                const delay = getRetryDelay(attempt + 1)
                if (delay > 0) {
                    await sleep(delay)
                }

                continue
            }

            break
        }
    }

    if (lastError instanceof CommsRequestError) {
        throw lastError
    }

    throw new CommsRequestError(describeTransportFailure(lastError, attempt + 1), {
        cause: lastError,
    })
}

/** Causes reported before the rest of the chain is dropped. */
const CAUSE_CHAIN_LIMIT = 3

/**
 * Builds the message for a request that never produced a response.
 *
 * `fetch` reports every transport problem as the same `fetch failed`, and puts
 * the reason a caller actually needs — `ENOTFOUND`, `ECONNRESET`, a TLS failure
 * — in `cause`. Dropping that leaves an unattributable error in the logs, so
 * unwrap the chain into the message and keep the original as `cause`.
 */
function describeTransportFailure(error: Error | undefined, attempts: number): string {
    const base = error?.message ?? 'Request failed'
    const cause = describeCauseChain(error)
    const tries = attempts > 1 ? ` after ${attempts} attempts` : ''

    return cause ? `${base} (${cause})${tries}` : `${base}${tries}`
}

function describeCauseChain(error: Error | undefined): string | undefined {
    const descriptions: string[] = []

    for (const cause of causeChain(error)) {
        const description = describeCause(cause)
        if (description) {
            descriptions.push(description)
        }
    }

    return descriptions.length > 0 ? descriptions.join(' <- ') : undefined
}

/**
 * Walks an error's `cause` chain, stopping at {@link CAUSE_CHAIN_LIMIT} and on
 * a cycle. A failed connect can carry one error per address it tried; the first
 * is representative and the rest repeat the same failure.
 */
function* causeChain(error: Error | undefined): Generator<Error> {
    const seen = new Set<unknown>()
    let current: unknown = error?.cause
    let depth = 0

    while (current instanceof Error && !seen.has(current) && depth < CAUSE_CHAIN_LIMIT) {
        seen.add(current)
        depth++
        yield current

        const aggregated = current instanceof AggregateError ? current.errors[0] : undefined
        current = aggregated ?? current.cause
    }
}

function describeCause(error: Error): string {
    const code = (error as { code?: unknown }).code

    return typeof code === 'string' && code.length > 0 ? `${code}: ${error.message}` : error.message
}

async function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
}

const timeoutErrorName = 'TimeoutError'

/**
 * Transport-level failure codes worth another attempt: the request never got an
 * answer, so nothing about the response argues against retrying. `UND_ERR_SOCKET`
 * covers the HTTP/2 `GOAWAY` an edge proxy sends when it retires a pooled
 * connection, which is otherwise indistinguishable from any other `fetch failed`.
 */
const NETWORK_ERROR_CODES = new Set([
    'ECONNREFUSED',
    'ECONNRESET',
    'EAI_AGAIN',
    'ENOTFOUND',
    'EPIPE',
    'ETIMEDOUT',
    'UND_ERR_SOCKET',
])

function isNetworkError(error: Error): boolean {
    return (
        error.name === 'TypeError' ||
        error.name === timeoutErrorName ||
        error.message.toLowerCase().includes('network') ||
        hasNetworkErrorCode(error)
    )
}

function hasNetworkErrorCode(error: Error): boolean {
    // The code can be on the error itself — a `customFetch` is free to reject
    // with one directly — or on anything `fetch` wrapped to produce it.
    if (hasRetryableCode(error)) {
        return true
    }

    for (const cause of causeChain(error)) {
        if (hasRetryableCode(cause)) {
            return true
        }
    }

    return false
}

function hasRetryableCode(error: Error): boolean {
    const code = (error as { code?: unknown }).code

    return typeof code === 'string' && NETWORK_ERROR_CODES.has(code)
}

/** First retry delay, doubling by {@link RETRY_DELAY_FACTOR} per attempt. */
const RETRY_BASE_DELAY_MS = 100
const RETRY_DELAY_FACTOR = 4
const RETRY_MAX_DELAY_MS = 2000

/**
 * How long to wait before retry `retryCount` (1-based).
 *
 * A retired connection takes a moment to be torn down and replaced, so retrying
 * immediately just re-dispatches onto the socket that is going away and burns
 * the whole retry budget inside a second. The delay grows so the later attempts
 * land on a fresh connection, and carries jitter because one retirement hits
 * every pooled connection at once: without it, every caller reconnects in step.
 */
function getRetryDelay(retryCount: number): number {
    const delay = Math.min(
        RETRY_BASE_DELAY_MS * RETRY_DELAY_FACTOR ** (retryCount - 1),
        RETRY_MAX_DELAY_MS,
    )

    return delay / 2 + Math.random() * (delay / 2)
}
