import {
    fromCustomFetch,
    getDefaultFetch,
    withRetry,
    withTimeout,
    type Fetch,
    type FetchResponse,
} from '@todoist/sdk-core'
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

/**
 * Sends a request, retrying it when it gets no response: a connection that
 * fails or drops, or an attempt that times out. sdk-core's `withRetry` decides
 * which (a write is retried only when it carries an `X-Request-Id`) and waits
 * longer before each attempt. Error statuses aren't retried.
 *
 * Every failure rejects with a {@link CommsRequestError}: an error status with
 * its status, body and headers, and anything else with the failure as its
 * `cause` (sdk-core's `NetworkError` when no response arrived).
 */
export async function fetchWithRetry<T>(
    url: string,
    options: RequestInit & { timeout?: number; ignoreResponseBody?: boolean },
    maxRetries: number = 3,
    customFetch?: CustomFetch,
): Promise<HttpResponse<T>> {
    // Each attempt gets its own timeout, which covers reading the body too.
    const send = withRetry(withTimeout(resolveFetch(customFetch)), { retries: maxRetries })
    const { ignoreResponseBody, ...init } = options

    let response: FetchResponse
    try {
        response = await send(url, init)
    } catch (error) {
        throw toCommsError(error)
    }

    if (ignoreResponseBody && response.ok) {
        // Release the connection without reading the body. The cancel isn't
        // awaited, so it can't delay the result. A customFetch response has no
        // stream and is left unread.
        response.body?.cancel().catch(() => undefined)

        return {
            data: undefined as T,
            status: response.status,
            headers: headersToObject(response.headers),
        }
    }

    let responseText: string
    try {
        responseText = await response.text()
    } catch (error) {
        throw toCommsError(error, response.headers)
    }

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

    return {
        data: transformTimestamps(camelCaseKeys(responseData)) as T,
        status: response.status,
        headers: headersToObject(response.headers),
    }
}

/**
 * A failure that got no usable response, as a {@link CommsRequestError} with
 * the same message and the failure as its `cause`. `headers` are those of a
 * response whose body then failed to arrive.
 */
function toCommsError(error: unknown, headers?: Headers): CommsRequestError {
    // A customFetch can reject with a CommsRequestError of its own; keep its
    // status, body and headers rather than burying them in a `cause`.
    if (error instanceof CommsRequestError) return error
    const failure = error instanceof Error ? error : new Error(String(error))
    return new CommsRequestError(failure.message, { cause: failure, headers })
}
