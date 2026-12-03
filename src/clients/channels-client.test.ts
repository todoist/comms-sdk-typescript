import { http, HttpResponse } from 'msw'
import { describe, expect, expectTypeOf, it } from 'vitest'
import { CommsApi } from '../comms-api'
import {
    CHANNEL_ICON_NAMES,
    type Channel,
    type ChannelIconName,
    type CreateChannelArgs,
} from '../index'
import { server } from '../testUtils/msw-setup'
import {
    TEST_API_BASE_URL as BASE,
    TEST_API_TOKEN,
    TEST_CHANNEL_ID,
} from '../testUtils/test-defaults'

const CHANNEL_RESPONSE = {
    id: TEST_CHANNEL_ID,
    name: 'General',
    creator: 1,
    public: true,
    workspace_id: 1,
    archived: false,
    created_ts: 1_609_459_200,
    version: 1,
}

describe('ChannelsClient — wire serialization', () => {
    it.each([
        ['createChannel', true],
        ['createChannel', false],
        ['updateChannel', true],
        ['updateChannel', false],
    ] as const)(
        '%s sends use_default_recipients: %s and empty default audience arrays',
        async (method, useDefaultRecipients) => {
            const suffix = method === 'createChannel' ? 'add' : 'update'
            let body: Record<string, unknown> | undefined
            server.use(
                http.post(`${BASE}/channels/${suffix}`, async ({ request }) => {
                    body = (await request.json()) as Record<string, unknown>
                    return HttpResponse.json(CHANNEL_RESPONSE)
                }),
            )

            const api = new CommsApi(TEST_API_TOKEN)
            if (method === 'createChannel') {
                await api.channels.createChannel({
                    workspaceId: 1,
                    name: 'General',
                    useDefaultRecipients,
                    defaultGroups: [],
                    defaultRecipients: [],
                })
            } else {
                await api.channels.updateChannel({
                    id: TEST_CHANNEL_ID,
                    name: 'General',
                    useDefaultRecipients,
                    defaultGroups: [],
                    defaultRecipients: [],
                })
            }

            expect(body).toMatchObject({
                use_default_recipients: useDefaultRecipients,
                default_groups: [],
                default_recipients: [],
            })
        },
    )

    it('createChannel sends iconName as icon_name and returns it as iconName', async () => {
        let body: Record<string, unknown> | undefined
        server.use(
            http.post(`${BASE}/channels/add`, async ({ request }) => {
                body = (await request.json()) as Record<string, unknown>
                return HttpResponse.json({ ...CHANNEL_RESPONSE, icon_name: 'heart' })
            }),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        const channel = await api.channels.createChannel({
            workspaceId: 1,
            name: 'General',
            iconName: 'heart',
        })

        expect(body).toMatchObject({ icon_name: 'heart' })
        expect(channel.iconName).toBe('heart')
    })

    it('updateChannel sends only the fields given, without requiring name', async () => {
        let body: Record<string, unknown> | undefined
        server.use(
            http.post(`${BASE}/channels/update`, async ({ request }) => {
                body = (await request.json()) as Record<string, unknown>
                return HttpResponse.json(CHANNEL_RESPONSE)
            }),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        await api.channels.updateChannel({ id: TEST_CHANNEL_ID, iconName: 'airplane' })

        expect(body).toEqual({ id: TEST_CHANNEL_ID, icon_name: 'airplane' })
    })

    it('updateChannel sends icon_name: null to reset the icon to the default', async () => {
        let body: Record<string, unknown> | undefined
        server.use(
            http.post(`${BASE}/channels/update`, async ({ request }) => {
                body = (await request.json()) as Record<string, unknown>
                return HttpResponse.json({ ...CHANNEL_RESPONSE, icon_name: null })
            }),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        const channel = await api.channels.updateChannel({ id: TEST_CHANNEL_ID, iconName: null })

        expect(body).toEqual({ id: TEST_CHANNEL_ID, icon_name: null })
        expect(channel.iconName).toBeNull()
    })
})

describe('ChannelsClient — icon names in responses', () => {
    it('reads an icon name this SDK does not list yet as the default icon', async () => {
        server.use(
            http.get(`${BASE}/channels/getone`, () =>
                HttpResponse.json({ ...CHANNEL_RESPONSE, icon_name: 'icon-from-a-newer-api' }),
            ),
        )

        const api = new CommsApi(TEST_API_TOKEN)
        const channel = await api.channels.getChannel(TEST_CHANNEL_ID)

        expect(channel.iconName).toBeNull()
    })

    it('types icon names as the listed names only', () => {
        expectTypeOf<ChannelIconName>().toEqualTypeOf<(typeof CHANNEL_ICON_NAMES)[number]>()
        expectTypeOf<Channel['iconName']>().toEqualTypeOf<ChannelIconName | null | undefined>()

        const args: CreateChannelArgs = {
            workspaceId: 1,
            name: 'General',
            // @ts-expect-error Only the names in CHANNEL_ICON_NAMES are accepted.
            iconName: 'icon-from-a-newer-api',
        }
        void args
    })

    it('lists each icon name once', () => {
        expect(new Set(CHANNEL_ICON_NAMES).size).toBe(CHANNEL_ICON_NAMES.length)
    })
})
