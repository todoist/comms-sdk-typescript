import {
    createApiClient,
    type ApiRequestError,
    type Fetch,
    type FetchResponse,
    type MultipartBody,
} from '@todoist/sdk-core'
import { CommsRequestError } from '../types/errors'
import type { CustomFetch, CustomHeaders, HttpMethod, HttpResponse } from '../types/http'
import { transformTimestamps } from '../utils/timestamp-conversion'
import { headersToObject, resolveFetch } from './fetch'

/**
 * The methods that get a generated `X-Request-Id`. The Comms API uses the id
 * only to tie its logs to the request, but sdk-core retries a write that got
 * no response only when it carries one, and the SDK has always retried writes:
 * creates carry their own client-generated id, and the other writes set state
 * rather than add to it.
 */
const WRITE_METHODS: HttpMethod[] = ['POST', 'PUT', 'PATCH']

const REQUEST_TIMEOUT_MS = 30_000

export type RequestArgs = {
    httpMethod: HttpMethod
    baseUri: string
    relativePath: string
    apiToken?: string
    /**
     * The JSON body, or for a `GET` the query parameters, with its keys
     * converted to snake_case. An array in a query or form goes as one
     * comma-separated value.
     */
    payload?: Record<string, unknown>
    /** A `multipart/form-data` body, sent as it is in place of `payload`. */
    body?: MultipartBody
    requestId?: string
    headers?: CustomHeaders
    customFetch?: CustomFetch
    formEncoded?: boolean
    /** Resolve on a 2xx response without reading its body. Error responses are still read. */
    ignoreResponseBody?: boolean
    /** How many times to retry a request that got no response. Defaults to sdk-core's 3. */
    maxRetries?: number
}

/** sdk-core's error for a request, as the {@link CommsRequestError} callers get. */
export function toCommsRequestError(error: ApiRequestError): CommsRequestError {
    return new CommsRequestError(error.message, {
        httpStatusCode: error.httpStatusCode,
        responseData: error.responseData,
        headers: error.headers,
        cause: error,
    })
}

/**
 * What a failed request rejects with: always a {@link CommsRequestError},
 * carrying the response's headers when one arrived, such as for a body that
 * stopped arriving, which sdk-core reports without them.
 */
function toCallerError(error: unknown, answeredWith: Headers | undefined): CommsRequestError {
    if (error instanceof CommsRequestError) {
        if (error.headers !== undefined || answeredWith === undefined) return error
        const withHeaders = new CommsRequestError(error.message, {
            httpStatusCode: error.httpStatusCode,
            responseData: error.responseData,
            headers: answeredWith,
            // `cause` is in the ES2022 lib, which the build doesn't load.
            cause: (error as { cause?: unknown }).cause,
        })
        withHeaders.stack = error.stack
        return withHeaders
    }
    const failure = error instanceof Error ? error : new Error(String(error))
    return new CommsRequestError(failure.message, { headers: answeredWith, cause: failure })
}

/**
 * Sends a request through sdk-core's API client: the bearer token, an
 * `X-Request-Id` generated for a write unless the caller gave one, the payload
 * in snake_case as a JSON or form body or, for a `GET`, as query parameters, a
 * multipart `body` as it is, a 30 second timeout per attempt and sdk-core's
 * retries. Resolves with the body in camelCase, its timestamps as `Date`s.
 *
 * Every failure rejects with a {@link CommsRequestError}: an error status with
 * its status, body (as the API sent it) and headers, and a request that got no
 * response with sdk-core's `NetworkError` as its `cause`.
 */
export async function request<T>(args: RequestArgs): Promise<HttpResponse<T>> {
    const {
        httpMethod,
        baseUri,
        relativePath,
        apiToken,
        payload,
        body,
        requestId,
        headers,
        customFetch,
        formEncoded,
        ignoreResponseBody,
        maxRetries,
    } = args

    // The headers of the response once one arrives, so that a failure after
    // it, such as a body that stops arriving, still reports its request id.
    let answeredWith: Headers | undefined
    const send = resolveFetch(customFetch)
    async function fetchNotingHeaders(...fetchArgs: Parameters<Fetch>): Promise<FetchResponse> {
        const response = await send(...fetchArgs)
        answeredWith = response.headers
        return response
    }

    const client = createApiClient({
        baseUrl: baseUri,
        token: apiToken || undefined,
        fetch: fetchNotingHeaders,
        timeout: REQUEST_TIMEOUT_MS,
        retry: maxRetries === undefined ? undefined : { retries: maxRetries },
        keyCase: 'snake_case',
        arrayFormat: 'comma',
        headers,
        requestIds: { methods: WRITE_METHODS },
        createError: toCommsRequestError,
    })

    try {
        const response = await client.requestWithResponse<unknown>({
            method: httpMethod,
            path: relativePath,
            query: httpMethod === 'GET' ? payload : undefined,
            body: httpMethod === 'GET' ? undefined : (body ?? payload),
            bodyType: formEncoded ? 'form' : 'json',
            requestId: requestId || undefined,
            ignoreResponseBody,
        })
        return {
            data: transformTimestamps(response.data) as T,
            status: response.status,
            headers: headersToObject(response.headers),
        }
    } catch (error: unknown) {
        throw toCallerError(error, answeredWith)
    }
}

export function isSuccess(response: HttpResponse): boolean {
    return response.status >= 200 && response.status < 300
}
