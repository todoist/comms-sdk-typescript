import { routeDefaultFetchToGlobal } from '@todoist/sdk-core/testing'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll } from 'vitest'

// In production, requests without a `customFetch` go through sdk-core's
// default fetch, which on Node is undici's own `fetch`. MSW intercepts the
// *global* `fetch`, not that separate undici instance, so route the suite's
// requests to the global `fetch` and MSW then intercepts them as usual.
//
// This file is a global `setupFiles` entry, so it runs before every test file.

/**
 * Undoes the routing for the rest of the test file, for a file that drives the
 * real transport against a local server, such as
 * `src/transport/real-transport.test.ts`.
 */
export const useRealTransport = routeDefaultFetchToGlobal()

// Create MSW server instance
export const server = setupServer()

// Only warn on unhandled requests instead of error, since transport/http-client.test.ts
// uses direct fetch mocking which bypasses MSW
export const listenOptions = { onUnhandledFrame: 'warn' } as const

// Start server before all tests
beforeAll(() => {
    server.listen(listenOptions)
})

// Reset handlers after each test
afterEach(() => {
    server.resetHandlers()
})

// Clean up after all tests
afterAll(() => {
    server.close()
})
