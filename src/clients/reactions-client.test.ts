import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { CommsApi } from '../comms-api'
import { server } from '../testUtils/msw-setup'
import {
    TEST_API_BASE_URL as BASE,
    TEST_API_TOKEN,
    TEST_COMMENT_ID,
} from '../testUtils/test-defaults'

describe('ReactionsClient — get', () => {
    it('returns each emoji exactly as the API sends it', async () => {
        let params: URLSearchParams | undefined
        server.use(
            http.get(`${BASE}/reactions/get`, ({ request }) => {
                params = new URL(request.url).searchParams
                // Camel-casing a key lowercases its first letter, which turns the circled M
                // emoji into a different character that the API does not accept back.
                return HttpResponse.json({ 'Ⓜ️': [1], '👍🏽': [2], '1️⃣': [3] })
            }),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        const reactions = await api.reactions.get({ commentId: TEST_COMMENT_ID })

        expect(params?.get('comment_id')).toBe(TEST_COMMENT_ID)
        expect(reactions).toEqual({ 'Ⓜ️': [1], '👍🏽': [2], '1️⃣': [3] })
    })
})
