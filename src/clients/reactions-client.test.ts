import { describe, expect, it } from 'vitest'
import { CommsApi } from '../comms-api'
import { apiMock } from '../testUtils/msw-setup'
import { TEST_API_TOKEN, TEST_COMMENT_ID } from '../testUtils/test-defaults'

describe('ReactionsClient — get', () => {
    it('returns each emoji exactly as the API sends it', async () => {
        apiMock.mockApiResponse({
            endpoint: 'reactions/get',
            // Camel-casing a key lowercases its first letter, which turns the circled M
            // emoji into a different character that the API does not accept back.
            data: { 'Ⓜ️': [1], '👍🏽': [2], '1️⃣': [3] },
        })

        const api = new CommsApi(TEST_API_TOKEN)
        const reactions = await api.reactions.get({ commentId: TEST_COMMENT_ID })

        expect(new URL(apiMock.getLastRequest().url).searchParams.get('comment_id')).toBe(
            TEST_COMMENT_ID,
        )
        expect(reactions).toEqual({ 'Ⓜ️': [1], '👍🏽': [2], '1️⃣': [3] })
    })
})
