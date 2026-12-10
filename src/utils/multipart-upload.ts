import { createMultipartBody, toFilePart } from '@todoist/sdk-core'
import { request } from '../transport/http-client'
import type { CustomFetch, CustomHeaders } from '../types/http'

/**
 * File content accepted by the upload helpers.
 *
 * - `Blob`/`File` — browser, or any runtime with a global `Blob` (Node 18+).
 * - `Uint8Array` — raw bytes (requires `fileName`). A Node `Buffer` is a `Uint8Array`,
 *   so reading a file with `fs` and passing the result works without conversion.
 *
 * Both are universal types, so the published `.d.ts` stays free of Node-only globals
 * (`Buffer`, `NodeJS.*`) and the helper pulls in no Node built-ins — keeping the browser
 * bundle clean.
 */
export type UploadFile = Blob | Uint8Array

type UploadMultipartFileArgs = {
    /** Base API URI with trailing slash, e.g. `https://comms.todoist.com/api/v1.0/`. */
    baseUrl: string
    /** API token used for `Authorization: Bearer`. */
    authToken: string
    /** Relative endpoint path, e.g. `attachments/upload`. */
    endpoint: string
    /** File content to upload. */
    file: UploadFile
    /** File name. Required for raw `Uint8Array` bytes; inferred from a `File`. */
    fileName?: string
    /** MIME type. Defaults to the `Blob`'s type or one inferred from the file extension. */
    contentType?: string
    /** Extra multipart fields to send alongside the file metadata fields. */
    additionalFields?: Record<string, string | number | boolean | undefined | null>
    /**
     * Network-error retry count. Defaults to `0` — unlike JSON requests, a retry here
     * resends the entire file body, so large uploads aren't retried automatically.
     */
    maxRetries?: number
    /**
     * The upload's `X-Request-Id`. One is generated when this is left out: a
     * `POST` is only retried when it carries one.
     */
    requestId?: string
    /** Optional headers sent with the request. Cannot override `Authorization`, `X-Request-Id` or `Content-Type`. */
    headers?: CustomHeaders
    /** Optional custom fetch implementation. */
    customFetch?: CustomFetch
}

/**
 * Upload a file using `multipart/form-data`.
 *
 * The body is sdk-core's multipart body: one `Blob` holding the whole request,
 * sent with its own `Content-Type`, so it works unchanged in the browser and in
 * Node.js, whichever `fetch` ends up sending it. The `file` part is sent first,
 * then the `file_name`, `file_size` and `underlying_type` fields (the canonical
 * Comms upload shape); any `additionalFields` are merged in and override the
 * derived values. The request goes through {@link request}, so it carries the
 * bearer token and an `X-Request-Id`, and fails with a `CommsRequestError`.
 *
 * The response comes back camel-cased; callers validate its shape with the
 * appropriate schema.
 *
 * @throws sdk-core's `ArgumentError` for raw bytes without a `fileName`, a
 * `file` that is neither a `Blob` nor bytes, or a `contentType` that can't be
 * written into a header.
 */
export async function uploadMultipartFile<T>(args: UploadMultipartFileArgs): Promise<T> {
    const {
        baseUrl,
        authToken,
        endpoint,
        file,
        fileName,
        contentType,
        additionalFields,
        maxRetries = 0,
        requestId,
        headers,
        customFetch,
    } = args

    const part = toFilePart(file, { fileName, contentType })
    const body = createMultipartBody({
        file: part,
        fields: {
            file_name: part.name,
            file_size: part.size,
            underlying_type: part.type,
            ...additionalFields,
        },
    })

    const response = await request<T>({
        httpMethod: 'POST',
        baseUri: baseUrl,
        relativePath: endpoint,
        apiToken: authToken,
        body,
        requestId,
        headers,
        customFetch,
        maxRetries,
    })

    return response.data
}
