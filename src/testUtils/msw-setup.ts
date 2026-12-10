import { setupApiMock } from '@todoist/sdk-core/testing'
import { getCommsBaseUri } from '../consts/endpoints'

/**
 * sdk-core's mock of the Comms API, for the test file that imports this module
 * (directly, or through `msw-handlers.ts`). It routes sdk-core's default fetch
 * to the global `fetch`, which MSW intercepts, starts an MSW server that fails
 * any request no handler matches, and removes each test's handlers after it.
 *
 * Answer a request with `mockApiResponse`, giving the endpoint relative to the
 * versioned base URL (`users/get`) or as a full URL, and read it back with
 * `getLastRequest`, or `getAllRequests` for every request in the test. Add a
 * handler of your own with `server.use(...)`.
 */
export const apiMock = setupApiMock({ baseUrl: getCommsBaseUri() })

/** The MSW server, for handlers `mockApiResponse` doesn't cover. */
export const server = apiMock.server
