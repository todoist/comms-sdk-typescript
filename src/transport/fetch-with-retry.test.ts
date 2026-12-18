import { NetworkError } from '@todoist/sdk-core'
import { routeDefaultFetchToGlobal } from '@todoist/sdk-core/testing'
import { CommsRequestError } from '../types/errors'
import type { CustomFetchResponse } from '../types/http'
import { fetchWithRetry } from './fetch-with-retry'

// Send sdk-core's default fetch to the global `fetch`, which each test stubs
// to answer its requests, from now until the file's tests are done.
const restoreDefaultFetch = routeDefaultFetchToGlobal()
afterAll(restoreDefaultFetch)

let mockFetch: ReturnType<typeof vi.fn>

function createJsonResponse(body: unknown, status: number = 200): Response {
    return new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
    })
}

function createCustomFetchResponse(body: unknown, status: number = 200): CustomFetchResponse {
    return {
        ok: status >= 200 && status < 300,
        status,
        statusText: 'OK',
        headers: { 'content-type': 'application/json' },
        text: () => Promise.resolve(body === undefined ? '' : JSON.stringify(body)),
        json: () => Promise.resolve(body),
    }
}

/** A fetch that never answers, and rejects with the signal's reason once it aborts. */
function hangUntilAborted(_url: string, options?: RequestInit): Promise<Response> {
    return new Promise((_resolve, reject) => {
        const signal = options?.signal ?? undefined
        signal?.addEventListener('abort', () => reject(signal.reason), { once: true })
    })
}

describe('fetchWithRetry transport', () => {
    beforeEach(() => {
        vi.restoreAllMocks()
        vi.useRealTimers()

        mockFetch = vi.fn()
        globalThis.fetch = mockFetch as unknown as typeof fetch
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    it('sends the request with a signal that times it out', async () => {
        mockFetch.mockResolvedValueOnce(createJsonResponse({ id: 1 }))

        const response = await fetchWithRetry('https://api.test.com/users', {
            method: 'GET',
            timeout: 1000,
        })

        expect(response).toMatchObject({ status: 200, data: { id: 1 } })
        expect(mockFetch).toHaveBeenCalledWith(
            'https://api.test.com/users',
            expect.objectContaining({ method: 'GET', signal: expect.any(AbortSignal) }),
        )
    })

    it('cancels the body of a successful response when ignoreResponseBody is set', async () => {
        const cancel = vi.fn()
        const body = new ReadableStream({ cancel })
        mockFetch.mockResolvedValueOnce(new Response(body, { status: 200 }))

        const response = await fetchWithRetry('https://api.test.com/comments/remove', {
            method: 'POST',
            ignoreResponseBody: true,
        })

        expect(response.status).toBe(200)
        expect(response.data).toBeUndefined()
        expect(cancel).toHaveBeenCalledTimes(1)
        expect(mockFetch).toHaveBeenCalledTimes(1)
    })

    it('does not retry when cancelling the ignored body fails', async () => {
        const body = new ReadableStream({
            cancel: () => Promise.reject(new Error('cancel failed')),
        })
        mockFetch.mockResolvedValueOnce(new Response(body, { status: 200 }))

        await expect(
            fetchWithRetry('https://api.test.com/comments/remove', {
                method: 'POST',
                ignoreResponseBody: true,
            }),
        ).resolves.toMatchObject({ status: 200 })
        expect(mockFetch).toHaveBeenCalledTimes(1)
    })

    it('sends through the customFetch, with the timeout and a signal, when one is given', async () => {
        const customFetch = vi.fn().mockResolvedValue(createCustomFetchResponse({ id: 1 }))

        const response = await fetchWithRetry(
            'https://api.test.com/users',
            { method: 'GET', timeout: 1000 },
            3,
            customFetch,
        )

        expect(response).toMatchObject({ status: 200, data: { id: 1 } })
        expect(mockFetch).not.toHaveBeenCalled()
        expect(customFetch).toHaveBeenCalledWith(
            'https://api.test.com/users',
            expect.objectContaining({
                method: 'GET',
                timeout: 1000,
                signal: expect.any(AbortSignal),
            }),
        )
        expect(customFetch.mock.calls[0][1]).not.toHaveProperty('ignoreResponseBody')
    })

    it('retries timeout failures consistently', async () => {
        vi.useFakeTimers()

        mockFetch
            .mockImplementationOnce(hangUntilAborted)
            .mockResolvedValueOnce(createJsonResponse({ id: 1 }))

        const requestPromise = fetchWithRetry(
            'https://api.test.com/users',
            { method: 'GET', timeout: 20 },
            1,
        )

        await vi.advanceTimersByTimeAsync(20)
        // Past the retry backoff, which doesn't fire immediately.
        await vi.advanceTimersByTimeAsync(100)

        const response = await requestPromise

        expect(mockFetch).toHaveBeenCalledTimes(2)
        expect(response.status).toBe(200)
    })

    it('rejects a request that gets no answer in time', async () => {
        vi.useFakeTimers()

        mockFetch.mockImplementationOnce(hangUntilAborted)

        const requestPromise = fetchWithRetry(
            'https://api.test.com/users',
            { method: 'GET', timeout: 10 },
            0,
        )
        const requestExpectation = expect(requestPromise).rejects.toThrow(
            'Request timed out after 10ms',
        )

        await vi.advanceTimersByTimeAsync(10)

        await requestExpectation
    })

    it('times out a customFetch that ignores its signal', async () => {
        vi.useFakeTimers()

        const customFetch = vi.fn(() => new Promise<CustomFetchResponse>(() => undefined))

        const requestPromise = fetchWithRetry(
            'https://api.test.com/users',
            { method: 'GET', timeout: 10 },
            0,
            customFetch,
        )
        const requestExpectation = expect(requestPromise).rejects.toThrow(
            'Request timed out after 10ms',
        )

        await vi.advanceTimersByTimeAsync(10)

        await requestExpectation
    })
})

describe('fetchWithRetry transport failures', () => {
    beforeEach(() => {
        vi.restoreAllMocks()
        vi.useRealTimers()

        mockFetch = vi.fn()
        globalThis.fetch = mockFetch as unknown as typeof fetch
    })

    function createFetchFailure(cause: unknown): TypeError {
        const error = new TypeError('fetch failed')
        error.cause = cause
        return error
    }

    it('reports the underlying cause and the attempt count', async () => {
        const cause = Object.assign(new Error('getaddrinfo ENOTFOUND comms.todoist.com'), {
            code: 'ENOTFOUND',
        })
        mockFetch.mockRejectedValue(createFetchFailure(cause))

        await expect(
            fetchWithRetry('https://api.test.com/users', { method: 'GET' }, 1),
        ).rejects.toThrow(
            'fetch failed (ENOTFOUND: getaddrinfo ENOTFOUND comms.todoist.com) after 2 attempts',
        )
    })

    it("keeps sdk-core's NetworkError as the cause, and the original error under it", async () => {
        const transportError = createFetchFailure(new Error('read ECONNRESET'))
        mockFetch.mockRejectedValue(transportError)

        const error = await fetchWithRetry(
            'https://api.test.com/users',
            { method: 'GET' },
            0,
        ).catch((caught: unknown) => caught)

        expect(error).toBeInstanceOf(CommsRequestError)
        const cause = (error as CommsRequestError).cause
        expect(cause).toBeInstanceOf(NetworkError)
        expect(cause).toMatchObject({ attempts: 1, timedOut: false, cause: transportError })
    })

    it('does not retry an error that is not a failed connection', async () => {
        const invalid = new TypeError('Invalid URL')
        mockFetch.mockRejectedValue(invalid)

        const error = await fetchWithRetry(
            'https://api.test.com/users',
            { method: 'GET' },
            3,
        ).catch((caught: unknown) => caught)

        expect(mockFetch).toHaveBeenCalledTimes(1)
        expect(error).toBeInstanceOf(CommsRequestError)
        expect(error).toMatchObject({ message: 'Invalid URL', cause: invalid })
    })

    it('passes on a CommsRequestError a customFetch rejects with, as it is', async () => {
        const fromCaller = new CommsRequestError('Request failed with status 404', {
            httpStatusCode: 404,
            responseData: { error_code: 404 },
        })
        const customFetch = vi.fn().mockRejectedValue(fromCaller)

        const error = await fetchWithRetry(
            'https://api.test.com/users',
            { method: 'GET' },
            3,
            customFetch,
        ).catch((caught: unknown) => caught)

        expect(customFetch).toHaveBeenCalledTimes(1)
        expect(error).toBe(fromCaller)
    })

    it('sends a write without a request id once, since it may already have been applied', async () => {
        mockFetch.mockRejectedValue(new TypeError('fetch failed'))

        await expect(
            fetchWithRetry('https://api.test.com/threads/add', { method: 'POST', body: '{}' }, 3),
        ).rejects.toThrow(/^fetch failed$/)
        expect(mockFetch).toHaveBeenCalledTimes(1)
    })

    it('does not retry a successful response whose body stops arriving', async () => {
        const dropped = Object.assign(new TypeError('terminated'), {
            cause: Object.assign(new Error('other side closed'), { code: 'UND_ERR_SOCKET' }),
        })
        const body = new ReadableStream({
            start(controller) {
                controller.enqueue(new TextEncoder().encode('{"results":['))
                controller.error(dropped)
            },
        })
        mockFetch.mockResolvedValueOnce(
            new Response(body, { status: 200, headers: { 'X-Request-Id': 'req-1' } }),
        )

        const error = await fetchWithRetry(
            'https://api.test.com/users',
            { method: 'GET' },
            3,
        ).catch((caught: unknown) => caught)

        expect(mockFetch).toHaveBeenCalledTimes(1)
        expect(error).toBeInstanceOf(CommsRequestError)
        expect(error).toMatchObject({ message: 'terminated', requestId: 'req-1', cause: dropped })
    })

    it('unwraps the first address of an aggregated connect failure', async () => {
        const aggregate = new AggregateError(
            [
                Object.assign(new Error('connect ECONNREFUSED 10.0.0.1:443'), {
                    code: 'ECONNREFUSED',
                }),
            ],
            'all attempts failed',
        )
        mockFetch.mockRejectedValue(createFetchFailure(aggregate))

        await expect(
            fetchWithRetry('https://api.test.com/users', { method: 'GET' }, 0),
        ).rejects.toThrow(
            'fetch failed (all attempts failed <- ECONNREFUSED: connect ECONNREFUSED 10.0.0.1:443)',
        )
    })

    it('leaves a causeless failure message unchanged', async () => {
        mockFetch.mockRejectedValue(new TypeError('fetch failed'))

        await expect(
            fetchWithRetry('https://api.test.com/users', { method: 'GET' }, 0),
        ).rejects.toThrow(/^fetch failed$/)
    })
})

describe('fetchWithRetry backoff', () => {
    beforeEach(() => {
        vi.restoreAllMocks()
        vi.useRealTimers()

        mockFetch = vi.fn()
        globalThis.fetch = mockFetch as unknown as typeof fetch
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    it('retries a connection the server retired, identified by its cause code', async () => {
        // Not a TypeError, so only the cause code marks this as retryable.
        const goaway = new Error('socket error')
        goaway.cause = Object.assign(new Error('HTTP/2: "GOAWAY" frame received with code 0'), {
            code: 'UND_ERR_SOCKET',
        })
        mockFetch.mockRejectedValueOnce(goaway).mockResolvedValueOnce(createJsonResponse({ id: 1 }))

        const response = await fetchWithRetry('https://api.test.com/users', { method: 'GET' }, 1)

        expect(mockFetch).toHaveBeenCalledTimes(2)
        expect(response.status).toBe(200)
    })

    it('retries a coded error thrown directly by a custom fetch', async () => {
        // No cause, not a TypeError: the code on the error itself is the only
        // thing marking it retryable.
        const socketError = Object.assign(new Error('socket error'), { code: 'UND_ERR_SOCKET' })
        const customFetch = vi
            .fn()
            .mockRejectedValueOnce(socketError)
            .mockResolvedValueOnce(createCustomFetchResponse({ id: 1 }))

        const response = await fetchWithRetry(
            'https://api.test.com/users',
            { method: 'GET' },
            1,
            customFetch,
        )

        expect(customFetch).toHaveBeenCalledTimes(2)
        expect(response.status).toBe(200)
    })

    it('waits longer before each attempt so a retry can land on a new connection', async () => {
        vi.useFakeTimers()
        // Full jitter, so the delays are the whole computed backoff.
        vi.spyOn(Math, 'random').mockReturnValue(1)

        const goaway = new TypeError('fetch failed')
        mockFetch.mockRejectedValue(goaway)

        const requestPromise = fetchWithRetry('https://api.test.com/users', { method: 'GET' }, 3)
        const requestExpectation = expect(requestPromise).rejects.toThrow('after 4 attempts')

        await vi.advanceTimersByTimeAsync(0)
        expect(mockFetch).toHaveBeenCalledTimes(1)

        await vi.advanceTimersByTimeAsync(100)
        expect(mockFetch).toHaveBeenCalledTimes(2)

        await vi.advanceTimersByTimeAsync(400)
        expect(mockFetch).toHaveBeenCalledTimes(3)

        await vi.advanceTimersByTimeAsync(1600)
        expect(mockFetch).toHaveBeenCalledTimes(4)

        await requestExpectation
    })
})
