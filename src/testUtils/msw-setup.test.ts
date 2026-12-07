import { describe, expect, it } from 'vitest'
import { CommsApi } from '../comms-api'
import { getCommsBaseUri } from '../consts/endpoints'
import { apiMock } from './msw-setup'
import { TEST_API_TOKEN } from './test-defaults'

describe('msw setup', () => {
    it('fails a request that no handler matches instead of sending it to the real API', async () => {
        const error = await fetch(`${getCommsBaseUri()}users/get_session_user`).catch(
            (caught: unknown) => caught,
        )

        expect(error).toBeInstanceOf(TypeError)
        expect(error).toMatchObject({
            cause: {
                message: expect.stringContaining(
                    '[MSW] Cannot bypass a request when using the "error" strategy',
                ),
            },
        })
    })

    it('answers a client request at an endpoint joined to the versioned base URL, and records it', async () => {
        apiMock.mockApiResponse({
            method: 'POST',
            endpoint: 'hooks/unsubscribe',
            data: { status: 'ok' },
        })

        const result = await new CommsApi(TEST_API_TOKEN).hooks.unsubscribe({
            targetUrl: 'https://example.com/comms-hook',
        })

        expect(result).toEqual({ status: 'ok' })
        expect(apiMock.getLastRequest()).toMatchObject({
            method: 'POST',
            url: 'https://comms.todoist.com/api/v1.0/hooks/unsubscribe',
            headers: { authorization: `Bearer ${TEST_API_TOKEN}` },
            body: { target_url: 'https://example.com/comms-hook' },
        })
    })
})
