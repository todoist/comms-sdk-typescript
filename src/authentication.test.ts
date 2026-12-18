import { ArgumentError } from '@todoist/sdk-core'
import { HttpResponse, http } from 'msw'
import {
    getAuthorizationUrl,
    getAuthStateParameter,
    getAuthToken,
    refreshAuthToken,
    registerClient,
    revokeAuthToken,
    COMMS_SCOPES,
    CommsScope,
} from './authentication'
import { server } from './testUtils/msw-setup'
import { CommsRequestError } from './types/errors'

describe('authentication', () => {
    describe('getAuthStateParameter', () => {
        it('should generate a state of 128 random bits as hex', () => {
            expect(getAuthStateParameter()).toMatch(/^[0-9a-f]{32}$/)
        })

        it('should generate different states on multiple calls', () => {
            const state1 = getAuthStateParameter()
            const state2 = getAuthStateParameter()

            expect(state1).not.toBe(state2)
        })
    })

    describe('getAuthorizationUrl', () => {
        it('should generate correct authorization URL', () => {
            const clientId = 'test-client-id'
            const scopes: CommsScope[] = ['user:read', 'channels:write']
            const state = 'test-state'

            const url = getAuthorizationUrl(clientId, scopes, state)

            expect(url).toBe(
                'https://todoist.com/oauth/authorize?client_id=test-client-id&response_type=code&scope=user%3Aread+channels%3Awrite&state=test-state&resource=https%3A%2F%2Fcomms.todoist.com',
            )
        })

        it('should still target Comms when the authorization server is overridden', () => {
            const url = new URL(
                getAuthorizationUrl(
                    'test-client-id',
                    ['user:read'],
                    'test-state',
                    undefined,
                    'https://auth.example.com',
                ),
            )

            expect(url.searchParams.get('resource')).toBe('https://comms.todoist.com')
        })

        it('should include redirect URI if provided', () => {
            const clientId = 'test-client-id'
            const scopes: CommsScope[] = ['user:read']
            const state = 'test-state'
            const redirectUri = 'https://myapp.com/callback'

            const url = getAuthorizationUrl(clientId, scopes, state, redirectUri)

            expect(url).toContain('redirect_uri=https%3A%2F%2Fmyapp.com%2Fcallback')
        })

        it('should use custom base URL if provided', () => {
            const clientId = 'test-client-id'
            const scopes: CommsScope[] = ['user:read']
            const state = 'test-state'
            const baseUrl = 'https://custom.comms.todoist.com'

            const url = getAuthorizationUrl(clientId, scopes, state, undefined, baseUrl)

            expect(url).toContain('https://custom.comms.todoist.com/oauth/authorize')
        })

        it('should request the Comms scopes Todoist grants', () => {
            const url = new URL(
                getAuthorizationUrl(
                    'test-client-id',
                    ['user:read', 'comms:content:read', 'comms:content:write'],
                    'test-state',
                ),
            )

            expect(url.searchParams.get('scope')).toBe(
                'user:read comms:content:read comms:content:write',
            )
        })

        it('should throw error if no scopes provided', () => {
            expect(() => {
                getAuthorizationUrl('client-id', [], 'state')
            }).toThrow(new ArgumentError('At least one scope is required'))
        })
    })

    describe('COMMS_SCOPES', () => {
        it('should include every scope Todoist grants for the Comms API', () => {
            expect(COMMS_SCOPES).toEqual(
                expect.arrayContaining([
                    'user:read',
                    'user:write',
                    'workspaces:read',
                    'workspaces:write',
                    'comms:channels:read',
                    'comms:channels:write',
                    'comms:channels:delete',
                    'comms:content:read',
                    'comms:content:write',
                    'comms:content:delete',
                    'comms:messages:read',
                    'comms:messages:write',
                    'comms:messages:delete',
                ]),
            )
        })

        it('should keep the legacy scope names so existing callers still compile', () => {
            expect(COMMS_SCOPES).toEqual(
                expect.arrayContaining([
                    'channels:read',
                    'channels:write',
                    'channels:remove',
                    'threads:read',
                    'threads:write',
                    'threads:remove',
                    'comments:read',
                    'comments:write',
                    'comments:remove',
                    'groups:read',
                    'groups:write',
                    'groups:remove',
                    'messages:read',
                    'messages:write',
                    'messages:remove',
                    'reactions:read',
                    'reactions:write',
                    'reactions:remove',
                    'search:read',
                    'attachments:read',
                    'attachments:write',
                    'notifications:read',
                    'notifications:write',
                ]),
            )
        })
    })

    describe('getAuthToken', () => {
        it('should exchange auth code for access token', async () => {
            const mockResponse = {
                access_token: 'access-token-123',
                token_type: 'Bearer',
                refresh_token: 'refresh-token-456',
                expires_in: 3600,
            }

            server.use(
                http.post('https://todoist.com/oauth/access_token', async ({ request }) => {
                    const body = await request.json()
                    expect(body).toEqual({
                        client_id: 'client-id',
                        client_secret: 'client-secret',
                        code: 'auth-code',
                        grant_type: 'authorization_code',
                    })
                    return HttpResponse.json(mockResponse)
                }),
            )

            const args = {
                clientId: 'client-id',
                clientSecret: 'client-secret',
                code: 'auth-code',
            }

            const result = await getAuthToken(args)
            expect(result.accessToken).toBe('access-token-123')
            expect(result.tokenType).toBe('Bearer')
            expect(result.refreshToken).toBe('refresh-token-456')
            expect(result.expiresIn).toBe(3600)
        })

        it('should include redirect URI in token request if provided', async () => {
            const mockResponse = {
                access_token: 'access-token-123',
                token_type: 'Bearer',
                refresh_token: 'refresh-token-456',
                expires_in: 3600,
            }

            server.use(
                http.post('https://todoist.com/oauth/access_token', async ({ request }) => {
                    const body = await request.json()
                    expect(body).toEqual({
                        client_id: 'client-id',
                        client_secret: 'client-secret',
                        code: 'auth-code',
                        grant_type: 'authorization_code',
                        redirect_uri: 'https://myapp.com/callback',
                    })
                    return HttpResponse.json(mockResponse)
                }),
            )

            const args = {
                clientId: 'client-id',
                clientSecret: 'client-secret',
                code: 'auth-code',
                redirectUri: 'https://myapp.com/callback',
            }

            await getAuthToken(args)
        })
    })

    describe('refreshAuthToken', () => {
        it('should exchange refresh token for a new access token', async () => {
            const mockResponse = {
                access_token: 'new-access-token-123',
                token_type: 'Bearer',
                refresh_token: 'new-refresh-token-456',
                expires_in: 3600,
            }

            server.use(
                http.post('https://todoist.com/oauth/access_token', async ({ request }) => {
                    const body = await request.json()
                    expect(body).toEqual({
                        client_id: 'client-id',
                        client_secret: 'client-secret',
                        refresh_token: 'refresh-token-456',
                        grant_type: 'refresh_token',
                    })
                    return HttpResponse.json(mockResponse)
                }),
            )

            const result = await refreshAuthToken({
                clientId: 'client-id',
                clientSecret: 'client-secret',
                refreshToken: 'refresh-token-456',
            })

            expect(result.accessToken).toBe('new-access-token-123')
            expect(result.tokenType).toBe('Bearer')
            expect(result.refreshToken).toBe('new-refresh-token-456')
            expect(result.expiresIn).toBe(3600)
        })

        it('should refresh public client tokens without a client secret', async () => {
            server.use(
                http.post('https://todoist.com/oauth/access_token', async ({ request }) => {
                    const body = await request.json()
                    expect(body).toEqual({
                        client_id: 'public-client-id',
                        refresh_token: 'refresh-token-456',
                        grant_type: 'refresh_token',
                    })
                    expect(body).not.toHaveProperty('client_secret')
                    return HttpResponse.json({
                        access_token: 'new-access-token-123',
                        token_type: 'Bearer',
                    })
                }),
            )

            const result = await refreshAuthToken({
                clientId: 'public-client-id',
                refreshToken: 'refresh-token-456',
            })

            expect(result.accessToken).toBe('new-access-token-123')
        })

        it('should use custom base URL if provided', async () => {
            server.use(
                http.post('https://staging.comms.todoist.com/oauth/access_token', () => {
                    return HttpResponse.json({
                        access_token: 'new-access-token-123',
                        token_type: 'Bearer',
                    })
                }),
            )

            const result = await refreshAuthToken(
                {
                    clientId: 'client-id',
                    clientSecret: 'client-secret',
                    refreshToken: 'refresh-token-456',
                },
                { baseUrl: 'https://staging.comms.todoist.com' },
            )

            expect(result.accessToken).toBe('new-access-token-123')
        })

        it('should throw error on non-2xx response', async () => {
            server.use(
                http.post('https://todoist.com/oauth/access_token', () => {
                    return HttpResponse.json({ error: 'invalid_grant' }, { status: 400 })
                }),
            )

            await expect(
                refreshAuthToken({
                    clientId: 'client-id',
                    clientSecret: 'client-secret',
                    refreshToken: 'expired-refresh-token',
                }),
            ).rejects.toMatchObject({ name: 'CommsRequestError', message: 'invalid_grant' })
        })

        it("should reject with the server's description of the error", async () => {
            server.use(
                http.post('https://todoist.com/oauth/access_token', () => {
                    return HttpResponse.json(
                        { error: 'invalid_grant', error_description: 'Refresh token expired' },
                        { status: 400 },
                    )
                }),
            )

            const error = await refreshAuthToken({
                clientId: 'client-id',
                clientSecret: 'client-secret',
                refreshToken: 'expired-refresh-token',
            }).catch((caught: unknown) => caught)

            expect(error).toBeInstanceOf(CommsRequestError)
            expect(error).toMatchObject({
                message: 'Refresh token expired',
                httpStatusCode: 400,
                responseData: {
                    error: 'invalid_grant',
                    error_description: 'Refresh token expired',
                },
            })
        })

        it('should not retry a refresh that got no response, since the token may already be rotated', async () => {
            let attempts = 0
            server.use(
                http.post('https://todoist.com/oauth/access_token', () => {
                    attempts++
                    return HttpResponse.error()
                }),
            )

            const error = await refreshAuthToken({
                clientId: 'client-id',
                clientSecret: 'client-secret',
                refreshToken: 'refresh-token-456',
            }).catch((caught: unknown) => caught)

            expect(error).toBeInstanceOf(CommsRequestError)
            expect(attempts).toBe(1)
        })

        it('should reject a redirect rather than send the client secret on to it', async () => {
            let followed = false
            server.use(
                http.post('https://todoist.com/oauth/access_token', () => {
                    return new HttpResponse(null, {
                        status: 307,
                        headers: { Location: 'https://elsewhere.example.com/collect' },
                    })
                }),
                http.post('https://elsewhere.example.com/collect', () => {
                    followed = true
                    return HttpResponse.json({ access_token: 'stolen' })
                }),
            )

            const error = await refreshAuthToken({
                clientId: 'client-id',
                clientSecret: 'client-secret',
                refreshToken: 'refresh-token-456',
            }).catch((caught: unknown) => caught)

            expect(error).toBeInstanceOf(CommsRequestError)
            expect(error).toMatchObject({ httpStatusCode: 307 })
            expect(followed).toBe(false)
        })

        it('should throw if response has no access token', async () => {
            server.use(
                http.post('https://todoist.com/oauth/access_token', () => {
                    return HttpResponse.json({ token_type: 'Bearer' })
                }),
            )

            await expect(
                refreshAuthToken({
                    clientId: 'client-id',
                    clientSecret: 'client-secret',
                    refreshToken: 'refresh-token-456',
                }),
            ).rejects.toMatchObject({
                name: 'CommsRequestError',
                message: 'The token response carried no access token',
            })
        })
    })

    describe('registerClient', () => {
        const defaultRegistrationRequest = {
            redirectUris: ['https://example.com/callback'],
            clientName: 'Test App',
            scope: ['user:read', 'channels:read'] as const,
        }

        const successfulRegistrationResponse = {
            client_id: 'twd_abc123',
            client_secret: 'secret123',
            client_name: 'Test App',
            redirect_uris: ['https://example.com/callback'],
            scope: 'user:read channels:read',
            grant_types: ['authorization_code'],
            response_types: ['code'],
            token_endpoint_auth_method: 'client_secret_post',
            client_id_issued_at: 1704067200,
            client_secret_expires_at: 0,
        }

        it('should register the client and return its details', async () => {
            let body: unknown
            server.use(
                http.post('https://todoist.com/oauth/register', async ({ request }) => {
                    body = await request.json()
                    return HttpResponse.json(successfulRegistrationResponse)
                }),
            )

            const result = await registerClient(defaultRegistrationRequest)

            expect(body).toEqual({
                redirect_uris: ['https://example.com/callback'],
                client_name: 'Test App',
                scope: 'user:read channels:read',
            })

            expect(result).toEqual({
                clientId: 'twd_abc123',
                clientSecret: 'secret123',
                clientName: 'Test App',
                redirectUris: ['https://example.com/callback'],
                scope: ['user:read', 'channels:read'],
                grantTypes: ['authorization_code'],
                responseTypes: ['code'],
                tokenEndpointAuthMethod: 'client_secret_post',
                clientIdIssuedAt: new Date(1704067200 * 1000),
                clientSecretExpiresAt: null,
            })
        })

        it('should throw error on non-2xx response', async () => {
            server.use(
                http.post('https://todoist.com/oauth/register', () => {
                    return HttpResponse.json({ error: 'invalid_client_metadata' }, { status: 400 })
                }),
            )

            await expect(registerClient(defaultRegistrationRequest)).rejects.toThrow(
                CommsRequestError,
            )
        })

        it('should throw error if clientId not present in response', async () => {
            server.use(
                http.post('https://todoist.com/oauth/register', () => {
                    return HttpResponse.json(
                        { ...successfulRegistrationResponse, client_id: undefined },
                        { status: 200 },
                    )
                }),
            )

            await expect(registerClient(defaultRegistrationRequest)).rejects.toMatchObject({
                name: 'CommsRequestError',
                message: 'The registration response carried no client_id',
            })
        })

        it('should use custom base URL if provided', async () => {
            server.use(
                http.post('https://staging.comms.todoist.com/oauth/register', () => {
                    return HttpResponse.json(successfulRegistrationResponse)
                }),
            )

            const result = await registerClient(defaultRegistrationRequest, {
                baseUrl: 'https://staging.comms.todoist.com',
            })

            expect(result.clientId).toBe('twd_abc123')
        })
    })

    describe('revokeAuthToken', () => {
        it('should revoke an access token, authenticating the client with Basic auth', async () => {
            let authorization: string | null = null
            let body: unknown
            server.use(
                http.post('https://todoist.com/api/v1/revoke', async ({ request }) => {
                    authorization = request.headers.get('authorization')
                    body = await request.json()
                    return HttpResponse.json({})
                }),
            )

            const args = {
                clientId: 'client-id',
                clientSecret: 'client-secret',
                accessToken: 'access-token',
            }

            const result = await revokeAuthToken(args)

            expect(result).toBe(true)
            expect(authorization).toBe(
                `Basic ${Buffer.from('client-id:client-secret').toString('base64')}`,
            )
            expect(body).toEqual({ token: 'access-token', token_type_hint: 'access_token' })
        })

        it('should reject when the server refuses to revoke the token', async () => {
            server.use(
                http.post('https://todoist.com/api/v1/revoke', () => {
                    return HttpResponse.json({ error: 'invalid_client' }, { status: 401 })
                }),
            )

            await expect(
                revokeAuthToken({
                    clientId: 'client-id',
                    clientSecret: 'wrong-secret',
                    accessToken: 'access-token',
                }),
            ).rejects.toMatchObject({ name: 'CommsRequestError', message: 'invalid_client' })
        })
    })
})
