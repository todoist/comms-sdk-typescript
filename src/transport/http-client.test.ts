import { ApiRequestError, NetworkError } from '@todoist/sdk-core'
import { routeDefaultFetchToGlobal } from '@todoist/sdk-core/testing'
import { vi } from 'vitest'
import { CommsRequestError } from '../types/errors'
import { isSuccess, request } from './http-client'

const mockFetch = vi.fn()
global.fetch = mockFetch as unknown as typeof fetch

// Send sdk-core's default fetch to the global `fetch`, which this file stubs,
// from now until the file's tests are done.
const restoreDefaultFetch = routeDefaultFetchToGlobal()
afterAll(restoreDefaultFetch)

describe('httpClient', () => {
    beforeEach(() => {
        mockFetch.mockClear()
    })

    describe('request', () => {
        it('should make successful GET request, with no Content-Type since it sends no body', async () => {
            const mockResponse = {
                ok: true,
                status: 200,
                text: () => Promise.resolve(JSON.stringify({ id: 1, user_name: 'test' })),
                headers: new Headers({ 'content-type': 'application/json' }),
                clone: function () {
                    return this
                },
            }
            mockFetch.mockResolvedValueOnce(mockResponse as Response)

            const result = await request({
                httpMethod: 'GET',
                baseUri: 'https://api.test.com',
                relativePath: '/users',
                apiToken: 'token',
            })

            expect(mockFetch).toHaveBeenCalledWith(
                'https://api.test.com/users',
                expect.objectContaining({
                    method: 'GET',
                    headers: {
                        Authorization: 'Bearer token',
                    },
                    timeout: 30000,
                }),
            )
            expect(result.data).toEqual({ id: 1, userName: 'test' })
            expect(result.status).toBe(200)
        })

        it('should make successful POST request with payload', async () => {
            const mockResponse = {
                ok: true,
                status: 201,
                text: () => Promise.resolve(JSON.stringify({ id: 1, created_at: '2023-01-01' })),
                headers: new Headers(),
                clone: function () {
                    return this
                },
            }
            mockFetch.mockResolvedValueOnce(mockResponse as Response)

            const payload = { userName: 'test', isActive: true }
            await request({
                httpMethod: 'POST',
                baseUri: 'https://api.test.com',
                relativePath: '/users',
                apiToken: 'token',
                payload,
            })

            expect(mockFetch).toHaveBeenCalledWith(
                'https://api.test.com/users',
                expect.objectContaining({
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: 'Bearer token',
                        // Generated for every write, so it can be retried.
                        'X-Request-Id': expect.any(String),
                    },
                    body: JSON.stringify({ user_name: 'test', is_active: true }),
                    timeout: 30000,
                }),
            )
        })

        it('should send custom headers without letting them override auth', async () => {
            const mockResponse = {
                ok: true,
                status: 200,
                text: () => Promise.resolve(JSON.stringify({ id: 1 })),
                headers: new Headers(),
                clone: function () {
                    return this
                },
            }
            mockFetch.mockResolvedValueOnce(mockResponse as Response)

            await request({
                httpMethod: 'GET',
                baseUri: 'https://api.test.com',
                relativePath: '/users',
                apiToken: 'token',
                headers: {
                    'Doist-Platform': 'cli',
                    Authorization: 'Bearer forged',
                },
            })

            expect(mockFetch).toHaveBeenCalledWith(
                'https://api.test.com/users',
                expect.objectContaining({
                    headers: {
                        'Doist-Platform': 'cli',
                        Authorization: 'Bearer token',
                    },
                }),
            )
        })

        it('should send a form body with its content type, whatever the custom headers say', async () => {
            mockFetch.mockResolvedValueOnce(
                new Response(JSON.stringify({ id: 1 }), { status: 200 }),
            )

            await request({
                httpMethod: 'POST',
                baseUri: 'https://api.test.com',
                relativePath: '/register',
                apiToken: 'token',
                payload: {
                    redirectUris: ['https://a.test/cb', 'https://b.test/cb'],
                    clientName: 'CLI',
                },
                headers: { 'content-type': 'application/json', 'Doist-Platform': 'cli' },
                formEncoded: true,
            })

            expect(mockFetch).toHaveBeenCalledWith(
                'https://api.test.com/register',
                expect.objectContaining({
                    method: 'POST',
                    headers: {
                        'Doist-Platform': 'cli',
                        'Content-Type': 'application/x-www-form-urlencoded',
                        Authorization: 'Bearer token',
                        'X-Request-Id': expect.any(String),
                    },
                    body: 'redirect_uris=https%3A%2F%2Fa.test%2Fcb%2Chttps%3A%2F%2Fb.test%2Fcb&client_name=CLI',
                }),
            )
        })

        it('should drop custom headers that match auth or request id in any case', async () => {
            const mockResponse = {
                ok: true,
                status: 200,
                text: () => Promise.resolve(JSON.stringify({ id: 1 })),
                headers: new Headers(),
                clone: function () {
                    return this
                },
            }
            mockFetch.mockResolvedValueOnce(mockResponse as Response)

            await request({
                httpMethod: 'POST',
                baseUri: 'https://api.test.com',
                relativePath: '/users',
                apiToken: 'token',
                requestId: 'req-123',
                headers: {
                    'Doist-Platform': 'cli',
                    authorization: 'Bearer forged',
                    'x-request-id': 'forged',
                },
            })

            expect(mockFetch).toHaveBeenCalledWith(
                'https://api.test.com/users',
                expect.objectContaining({
                    headers: {
                        'Doist-Platform': 'cli',
                        Authorization: 'Bearer token',
                        'X-Request-Id': 'req-123',
                    },
                }),
            )
        })

        it('should send the result of a headers function', async () => {
            const mockResponse = {
                ok: true,
                status: 200,
                text: () => Promise.resolve(JSON.stringify({ id: 1 })),
                headers: new Headers(),
                clone: function () {
                    return this
                },
            }
            mockFetch.mockResolvedValueOnce(mockResponse as Response)

            await request({
                httpMethod: 'GET',
                baseUri: 'https://api.test.com',
                relativePath: '/users',
                apiToken: 'token',
                headers: () => ({ 'Doist-Platform': 'cli' }),
            })

            expect(mockFetch).toHaveBeenCalledWith(
                'https://api.test.com/users',
                expect.objectContaining({
                    headers: {
                        'Doist-Platform': 'cli',
                        Authorization: 'Bearer token',
                    },
                }),
            )
        })

        it('should handle GET request with query parameters', async () => {
            const mockResponse = {
                ok: true,
                status: 200,
                text: () => Promise.resolve(JSON.stringify([])),
                headers: new Headers(),
                clone: function () {
                    return this
                },
            }
            mockFetch.mockResolvedValueOnce(mockResponse as Response)

            const params = { workspaceId: 1, isActive: true }
            await request({
                httpMethod: 'GET',
                baseUri: 'https://api.test.com',
                relativePath: '/users',
                apiToken: 'token',
                payload: params,
            })

            expect(mockFetch).toHaveBeenCalledWith(
                'https://api.test.com/users?workspace_id=1&is_active=true',
                expect.objectContaining({
                    method: 'GET',
                }),
            )
        })

        it('should throw CommsRequestError on HTTP error', async () => {
            const mockResponse = {
                ok: false,
                status: 404,
                text: () => Promise.resolve(JSON.stringify({ error: 'Not found' })),
                headers: new Headers(),
                clone: function () {
                    return this
                },
            }
            mockFetch.mockResolvedValueOnce(mockResponse as Response)

            await expect(
                request({
                    httpMethod: 'GET',
                    baseUri: 'https://api.test.com',
                    relativePath: '/users',
                    apiToken: 'token',
                }),
            ).rejects.toThrow(CommsRequestError)
        })

        it('should put the response status, body and headers on the error', async () => {
            mockFetch.mockResolvedValueOnce(
                new Response(JSON.stringify({ error_code: 104, error_string: 'Too many' }), {
                    status: 429,
                    headers: { 'X-Request-Id': 'req-429', 'Retry-After': '3' },
                }),
            )

            const error = await request({
                httpMethod: 'GET',
                baseUri: 'https://api.test.com',
                relativePath: '/users',
                apiToken: 'token',
            }).catch((caught: unknown) => caught)

            expect(error).toBeInstanceOf(CommsRequestError)
            expect(error).toMatchObject({
                message: 'Request failed with status 429',
                httpStatusCode: 429,
                responseData: { error_code: 104, error_string: 'Too many' },
                requestId: 'req-429',
                retryAfterMs: 3000,
            })
            expect((error as CommsRequestError).cause).toBeInstanceOf(ApiRequestError)
        })

        it('should retry a write that got no response, sending the same request id', async () => {
            mockFetch
                .mockRejectedValueOnce(new TypeError('fetch failed'))
                .mockResolvedValueOnce(new Response(JSON.stringify({ id: 1 }), { status: 200 }))

            const result = await request({
                httpMethod: 'POST',
                baseUri: 'https://api.test.com',
                relativePath: '/threads/update',
                apiToken: 'token',
                payload: { id: 1, title: 'New title' },
            })

            expect(result.status).toBe(200)
            expect(mockFetch).toHaveBeenCalledTimes(2)
            const [first, second] = mockFetch.mock.calls.map(
                ([, init]) => (init as RequestInit).headers as Record<string, string>,
            )
            expect(first['X-Request-Id']).toEqual(expect.any(String))
            expect(second['X-Request-Id']).toBe(first['X-Request-Id'])
        })

        it('should send a GET payload as snake_case query parameters, arrays comma-separated', async () => {
            mockFetch.mockResolvedValueOnce(new Response('[]', { status: 200 }))

            await request({
                httpMethod: 'GET',
                baseUri: 'https://api.test.com/api/v1/',
                relativePath: 'threads/get',
                apiToken: 'token',
                payload: { channelId: 'c1', userIds: [1, 2], archived: undefined },
            })

            expect(mockFetch).toHaveBeenCalledWith(
                'https://api.test.com/api/v1/threads/get?channel_id=c1&user_ids=1%2C2',
                expect.objectContaining({ method: 'GET', body: undefined }),
            )
        })

        it('should cancel the body of a successful response it was told to ignore', async () => {
            const cancel = vi.fn()
            mockFetch.mockResolvedValueOnce(
                new Response(new ReadableStream({ cancel }), { status: 200 }),
            )

            const result = await request({
                httpMethod: 'POST',
                baseUri: 'https://api.test.com',
                relativePath: '/comments/remove',
                apiToken: 'token',
                payload: { id: 1 },
                ignoreResponseBody: true,
            })

            expect(result).toMatchObject({ status: 200, data: undefined })
            expect(cancel).toHaveBeenCalledTimes(1)
        })

        it('should reject with the response headers when a successful body stops arriving', async () => {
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
                new Response(body, { status: 200, headers: { 'X-Request-Id': 'req-200' } }),
            )

            const error = await request({
                httpMethod: 'GET',
                baseUri: 'https://api.test.com',
                relativePath: '/threads/get',
                apiToken: 'token',
            }).catch((caught: unknown) => caught)

            expect(mockFetch).toHaveBeenCalledTimes(1)
            expect(error).toBeInstanceOf(CommsRequestError)
            const cause = (error as CommsRequestError).cause
            expect(cause).toBeInstanceOf(NetworkError)
            // Rebuilt to add the response's headers, keeping sdk-core's message.
            expect(error).toMatchObject({
                message: (cause as NetworkError).message,
                requestId: 'req-200',
            })
            expect((cause as NetworkError).message).toMatch(/^terminated/)
        })

        it('should reject with the status, and no body, when an error response cannot be read', async () => {
            mockFetch.mockResolvedValueOnce({
                ok: false,
                status: 500,
                headers: new Headers({ 'X-Request-Id': 'req-500' }),
                text: () => Promise.reject(new Error('body stream failed')),
            })

            const error = await request({
                httpMethod: 'GET',
                baseUri: 'https://api.test.com',
                relativePath: '/users',
                apiToken: 'token',
            }).catch((caught: unknown) => caught)

            expect(mockFetch).toHaveBeenCalledTimes(1)
            expect(error).toBeInstanceOf(CommsRequestError)
            expect(error).toMatchObject({
                message: 'Request failed with status 500',
                httpStatusCode: 500,
                responseData: undefined,
                requestId: 'req-500',
            })
        })

        it('should retry on network errors', async () => {
            const mockResponse = {
                ok: true,
                status: 200,
                text: () => Promise.resolve(JSON.stringify({ id: 1 })),
                headers: new Headers(),
                clone: function () {
                    return this
                },
            }
            mockFetch
                .mockRejectedValueOnce(new TypeError('Network error'))
                .mockRejectedValueOnce(new TypeError('Network error'))
                .mockResolvedValueOnce(mockResponse as Response)

            const result = await request({
                httpMethod: 'GET',
                baseUri: 'https://api.test.com',
                relativePath: '/users',
                apiToken: 'token',
            })

            expect(mockFetch).toHaveBeenCalledTimes(3)
            expect(result.status).toBe(200)
        })
    })

    describe('isSuccess', () => {
        it('should return true for 2xx status codes', () => {
            expect(isSuccess({ status: 200, data: {}, headers: {} })).toBe(true)
            expect(isSuccess({ status: 201, data: {}, headers: {} })).toBe(true)
            expect(isSuccess({ status: 299, data: {}, headers: {} })).toBe(true)
        })

        it('should return false for non-2xx status codes', () => {
            expect(isSuccess({ status: 199, data: {}, headers: {} })).toBe(false)
            expect(isSuccess({ status: 300, data: {}, headers: {} })).toBe(false)
            expect(isSuccess({ status: 404, data: {}, headers: {} })).toBe(false)
            expect(isSuccess({ status: 500, data: {}, headers: {} })).toBe(false)
        })
    })
})
