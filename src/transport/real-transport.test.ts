import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { brotliCompressSync, deflateSync, gzipSync } from 'node:zlib'
import { CommsRequestError } from '../types/errors'
import { closeDefaultDispatcher } from './default-transport'
import { request } from './http-client'

// Exercise the real transport, sdk-core's default fetch (undici's own `fetch`
// on Node), against a real local server. This file doesn't import the MSW
// setup, which routes requests to the global `fetch`; there, compressed bodies
// are decoded by Node's global `fetch`, so only this file shows what the SDK
// does with them in production.

const PAYLOAD = {
    results: Array.from({ length: 200 }, (_, index) => ({
        thread_id: `thread-${index}`,
        title: `Thread number ${index}, padded out so the body spans more than one chunk`,
    })),
}

const ENCODERS = {
    gzip: gzipSync,
    deflate: deflateSync,
    br: brotliCompressSync,
} as const

let httpServer: Server
let baseUri: string
// How many connections the server has accepted, to tell a reused connection from a new one.
let connections = 0

beforeAll(async () => {
    httpServer = await new Promise<Server>((resolve) => {
        const s = createServer((request, response) => {
            const url = new URL(request.url ?? '/', 'http://localhost')
            const encoding = url.searchParams.get('encoding') as keyof typeof ENCODERS | null

            if (url.pathname === '/empty') {
                // A 200 that names an encoding but has no body, as some proxies send.
                response.writeHead(200, { 'content-encoding': 'gzip', 'x-request-id': 'req-1' })
                response.end()
                return
            }

            if (url.pathname === '/missing') {
                response.writeHead(404, {
                    'content-type': 'application/json',
                    'x-request-id': 'req-404',
                })
                response.end(JSON.stringify({ error_code: 404, error_string: 'Not found' }))
                return
            }

            const body = Buffer.from(JSON.stringify(PAYLOAD))
            const encoded = encoding ? ENCODERS[encoding](body) : body
            response.writeHead(200, {
                'content-type': 'application/json',
                'content-length': String(encoded.length),
                'x-request-id': 'req-1',
                ...(encoding ? { 'content-encoding': encoding } : {}),
            })
            response.end(encoded)
        })
        s.on('connection', () => {
            connections++
        })
        s.listen(0, '127.0.0.1', () => resolve(s))
    })
    baseUri = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`
})

afterAll(async () => {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()))
})

function getThreads() {
    return request({ httpMethod: 'GET', baseUri, relativePath: 'threads' })
}

describe('the real transport', () => {
    it.each(Object.keys(ENCODERS))(
        'decodes a %s body and camel-cases its keys',
        async (encoding) => {
            const response = await request<{ results: { threadId: string }[] }>({
                httpMethod: 'GET',
                baseUri,
                relativePath: 'threads',
                payload: { encoding },
                headers: { 'accept-encoding': encoding },
            })

            expect(response.status).toBe(200)
            expect(response.data.results).toHaveLength(200)
            expect(response.data.results[199].threadId).toBe('thread-199')
            expect(response.headers['x-request-id']).toBe('req-1')
        },
    )

    it('reads an empty body that names an encoding as no data', async () => {
        const response = await request({
            httpMethod: 'GET',
            baseUri,
            relativePath: 'empty',
            maxRetries: 0,
        })

        expect(response.status).toBe(200)
        expect(response.data).toBeUndefined()
    })

    it("puts an error response's request id on the error", async () => {
        const error = await request({
            httpMethod: 'GET',
            baseUri,
            relativePath: 'missing',
            maxRetries: 0,
        }).catch((caught: unknown) => caught)

        expect(error).toBeInstanceOf(CommsRequestError)
        expect(error).toMatchObject({ httpStatusCode: 404, requestId: 'req-404' })
    })

    it('sends nothing through the global fetch', async () => {
        const globalFetch = vi.spyOn(globalThis, 'fetch')

        await getThreads()

        expect(globalFetch).not.toHaveBeenCalled()
    })

    it('closes idle connections on closeDefaultDispatcher, and the next request opens a new one', async () => {
        await getThreads()
        const opened = connections

        await getThreads()
        expect(connections).toBe(opened)

        await closeDefaultDispatcher()
        const response = await getThreads()

        expect(response.status).toBe(200)
        expect(connections).toBe(opened + 1)
    })
})
