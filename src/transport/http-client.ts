import {
    buildHeaders,
    mergeHeaders,
    resolveCustomHeaders,
    resolveRequestId,
    serializeQuery,
} from '@todoist/sdk-core'
import type {
    CustomFetch,
    CustomHeaders,
    HttpMethod,
    HttpResponse,
    RequestConfig,
} from '../types/http'
import { snakeCaseKeys } from '../utils/case-conversion'
import { fetchWithRetry } from './fetch-with-retry'

/** Comms reads an array in a query string or form body as one comma-separated value. */
export function paramsSerializer(params: Record<string, unknown>): string {
    return serializeQuery(params, { arrayFormat: 'comma' })
}

/**
 * The methods that get a generated `X-Request-Id`. The Comms API uses the id
 * only to tie its logs to the request, but sdk-core retries a write that got
 * no response only when it carries one, and the SDK has always retried writes:
 * creates carry their own client-generated id, and the other writes set state
 * rather than add to it.
 */
const WRITE_METHODS: HttpMethod[] = ['POST', 'PUT', 'PATCH']

const JSON_CONTENT_TYPE = 'application/json'
const FORM_CONTENT_TYPE = 'application/x-www-form-urlencoded'

function getRequestConfiguration(
    baseURL: string,
    apiToken?: string,
    requestId?: string,
    customHeaders?: CustomHeaders,
    formEncoded?: boolean,
): RequestConfig {
    // A form body's content type sits above the custom headers so they can
    // never clobber it; the token and request id sit above both.
    const headers = buildHeaders({
        defaults: { 'Content-Type': JSON_CONTENT_TYPE },
        custom: formEncoded
            ? mergeHeaders(resolveCustomHeaders(customHeaders), {
                  'Content-Type': FORM_CONTENT_TYPE,
              })
            : customHeaders,
        authToken: apiToken || undefined,
        requestId: requestId || undefined,
    })

    return { baseURL, headers, timeout: 30000 }
}

export type RequestArgs = {
    httpMethod: HttpMethod
    baseUri: string
    relativePath: string
    apiToken?: string
    payload?: Record<string, unknown>
    requestId?: string
    headers?: CustomHeaders
    customFetch?: CustomFetch
    formEncoded?: boolean
    /** Resolve on a 2xx response without reading its body. Error responses are still read. */
    ignoreResponseBody?: boolean
}

export async function request<T>(args: RequestArgs): Promise<HttpResponse<T>> {
    const {
        httpMethod,
        baseUri,
        relativePath,
        apiToken,
        payload,
        requestId,
        headers,
        customFetch,
        formEncoded,
        ignoreResponseBody,
    } = args

    const url = new URL(relativePath, baseUri).toString()
    const config = getRequestConfiguration(
        baseUri,
        apiToken,
        resolveRequestId({
            method: httpMethod,
            url,
            requestId,
            policy: { methods: WRITE_METHODS },
        }),
        headers,
        formEncoded,
    )

    const options: RequestInit & { timeout?: number; ignoreResponseBody?: boolean } = {
        method: httpMethod,
        headers: config.headers,
        timeout: config.timeout,
        ...(ignoreResponseBody ? { ignoreResponseBody } : {}),
    }

    if (httpMethod === 'GET' && payload) {
        const searchParams = paramsSerializer(snakeCaseKeys(payload) as Record<string, unknown>)
        const urlWithParams = searchParams ? `${url}?${searchParams}` : url
        return fetchWithRetry<T>(urlWithParams, options, 3, customFetch)
    }

    if (payload && httpMethod !== 'GET') {
        const body = snakeCaseKeys(payload) as Record<string, unknown>
        options.body = formEncoded ? paramsSerializer(body) : JSON.stringify(body)
    }

    return fetchWithRetry<T>(url, options, 3, customFetch)
}

export function isSuccess(response: HttpResponse): boolean {
    return response.status >= 200 && response.status < 300
}
