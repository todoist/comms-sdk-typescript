import { fromCustomFetch, getDefaultFetch, type Fetch } from '@todoist/sdk-core'
import type { CustomFetch } from '../types/http'

/**
 * The fetch requests go through when the client has no `customFetch`:
 * sdk-core's default. On Node it is undici's own `fetch`, which offers HTTP/2,
 * honours the `HTTP_PROXY`, `HTTPS_PROXY` and `NO_PROXY` environment variables
 * and decodes compressed bodies. Elsewhere it is the global `fetch`. Idle
 * connections stay open for the next request until `CommsApi.close()`.
 */
const defaultFetch = getDefaultFetch()

/** The fetch a request goes through: the client's `customFetch`, or the default one. */
export function resolveFetch(customFetch: CustomFetch | undefined): Fetch {
    return customFetch ? fromCustomFetch(customFetch) : defaultFetch
}

/** A `Headers` object as the plain record an `HttpResponse` carries. */
export function headersToObject(headers: Headers): Record<string, string> {
    const result: Record<string, string> = {}
    headers.forEach((value, key) => {
        result[key] = value
    })
    return result
}
