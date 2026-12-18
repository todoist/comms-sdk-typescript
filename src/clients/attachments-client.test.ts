import { HttpResponse, http } from 'msw'
import { apiUrl } from '../testUtils/msw-handlers'
import { server } from '../testUtils/msw-setup'
import { mockWorkspace, TEST_API_TOKEN } from '../testUtils/test-defaults'
import { generateId, isValidUuidV7Base58 } from '../utils/uuidv7'
import { AttachmentsClient, ImageReadResultSchema } from './attachments-client'

const UPLOAD_URL = apiUrl('api/v1.0/attachments/upload')

const mockAttachmentResponse = {
    attachment_id: 'abc-123',
    url_type: 'file',
    file_name: 'diagram.png',
    file_size: 11,
    underlying_type: 'image/png',
    url: 'https://comms.todoist.com/attachments/abc-123/diagram.png',
    upload_state: 'uploaded',
}

describe('AttachmentsClient', () => {
    let client: AttachmentsClient

    beforeEach(() => {
        client = new AttachmentsClient({ apiToken: TEST_API_TOKEN })
    })

    describe('readText', () => {
        it('reads the text of a thread upload with the caller token', async () => {
            const uploadId = generateId()
            const threadId = generateId()
            let authorization: string | null = null
            let requestedPath: string | null = null
            server.use(
                http.get(apiUrl(`api/v1.0/files/text/${threadId}/${uploadId}`), ({ request }) => {
                    authorization = request.headers.get('Authorization')
                    requestedPath = new URL(request.url).pathname
                    return HttpResponse.json({
                        text: 'house,points\nGryffindor,482\n',
                        byte_length: 28,
                        truncated: false,
                    })
                }),
            )

            await expect(client.readText(uploadId, threadId)).resolves.toEqual({
                text: 'house,points\nGryffindor,482\n',
                byteLength: 28,
                truncated: false,
            })
            expect(authorization).toBe(`Bearer ${TEST_API_TOKEN}`)
            expect(requestedPath).toBe(`/api/v1.0/files/text/${threadId}/${uploadId}`)
        })

        it('rejects invalid IDs before making a request', async () => {
            let handlerCalled = false
            server.use(
                http.get(apiUrl('api/v1.0/files/text/*'), () => {
                    handlerCalled = true
                    return HttpResponse.json({})
                }),
            )

            await expect(client.readText('https://example.com/file', generateId())).rejects.toThrow(
                'invalid uploadId',
            )
            await expect(client.readText(generateId(), 'not-a-thread')).rejects.toThrow(
                'invalid threadId',
            )
            expect(handlerCalled).toBe(false)
        })
    })

    describe('readConversationText', () => {
        it('reads the start of a long conversation upload and says it was cut', async () => {
            const uploadId = generateId()
            const conversationId = generateId()
            let authorization: string | null = null
            let requestedPath: string | null = null
            server.use(
                http.get(
                    apiUrl(`api/v1.0/files/conversation_text/${conversationId}/${uploadId}`),
                    ({ request }) => {
                        authorization = request.headers.get('Authorization')
                        requestedPath = new URL(request.url).pathname
                        return HttpResponse.json({
                            text: 'line 1\nline 2\n',
                            byte_length: 14,
                            truncated: true,
                        })
                    },
                ),
            )

            await expect(client.readConversationText(uploadId, conversationId)).resolves.toEqual({
                text: 'line 1\nline 2\n',
                byteLength: 14,
                truncated: true,
            })
            expect(authorization).toBe(`Bearer ${TEST_API_TOKEN}`)
            expect(requestedPath).toBe(
                `/api/v1.0/files/conversation_text/${conversationId}/${uploadId}`,
            )
        })

        it('rejects invalid IDs before making a request', async () => {
            let handlerCalled = false
            server.use(
                http.get(apiUrl('api/v1.0/files/conversation_text/*'), () => {
                    handlerCalled = true
                    return HttpResponse.json({})
                }),
            )

            await expect(
                client.readConversationText('https://example.com/file', generateId()),
            ).rejects.toThrow('invalid uploadId')
            await expect(
                client.readConversationText(generateId(), 'not-a-conversation'),
            ).rejects.toThrow('invalid conversationId')
            expect(handlerCalled).toBe(false)
        })
    })

    describe('readConversationImage', () => {
        it('reads a conversation image by upload ID with the caller token', async () => {
            const uploadId = generateId()
            const conversationId = generateId()
            let authorization: string | null = null
            let requestedSearch: string | null = null
            server.use(
                http.get(
                    apiUrl(`api/v1.0/files/conversation_image/${conversationId}/${uploadId}`),
                    ({ request }) => {
                        authorization = request.headers.get('Authorization')
                        requestedSearch = new URL(request.url).search
                        return HttpResponse.json({
                            mime_type: 'image/png',
                            data_base64: 'AQID',
                            byte_length: 3,
                            extra_field: 'ignored',
                        })
                    },
                ),
            )

            await expect(client.readConversationImage(uploadId, conversationId)).resolves.toEqual({
                mimeType: 'image/png',
                dataBase64: 'AQID',
                byteLength: 3,
            })
            expect(authorization).toBe(`Bearer ${TEST_API_TOKEN}`)
            expect(requestedSearch).toBe('')
        })

        it('rejects invalid IDs before making a request', async () => {
            let handlerCalled = false
            server.use(
                http.get(apiUrl('api/v1.0/files/conversation_image/*'), () => {
                    handlerCalled = true
                    return HttpResponse.json({})
                }),
            )

            await expect(
                client.readConversationImage('https://example.com/image', generateId()),
            ).rejects.toThrow('invalid uploadId')
            await expect(
                client.readConversationImage(generateId(), 'not-a-conversation'),
            ).rejects.toThrow('invalid conversationId')
            expect(handlerCalled).toBe(false)
        })
    })

    describe('readImage', () => {
        it('accepts a 5 MiB image and rejects a larger response', () => {
            const image = Buffer.alloc(5 * 1024 * 1024)
            expect(
                ImageReadResultSchema.safeParse({
                    mimeType: 'image/png',
                    dataBase64: image.toString('base64'),
                    byteLength: image.length,
                }).success,
            ).toBe(true)
            expect(
                ImageReadResultSchema.safeParse({
                    mimeType: 'image/png',
                    dataBase64: image.toString('base64'),
                    byteLength: image.length + 1,
                }).success,
            ).toBe(false)
            expect(
                ImageReadResultSchema.safeParse({
                    mimeType: 'image/png',
                    dataBase64: Buffer.alloc(image.length + 2).toString('base64'),
                    byteLength: image.length,
                }).success,
            ).toBe(false)
        })

        it('reads a thread image by upload ID with the caller token', async () => {
            const uploadId = generateId()
            const threadId = generateId()
            let authorization: string | null = null
            let requestedPath: string | null = null
            let requestedSearch: string | null = null
            server.use(
                http.get(apiUrl(`api/v1.0/files/image/${threadId}/${uploadId}`), ({ request }) => {
                    authorization = request.headers.get('Authorization')
                    const url = new URL(request.url)
                    requestedPath = url.pathname
                    requestedSearch = url.search
                    return HttpResponse.json({
                        mime_type: 'image/png',
                        data_base64: 'AQID',
                        byte_length: 3,
                        extra_field: 'ignored',
                    })
                }),
            )

            await expect(client.readImage(uploadId, threadId)).resolves.toEqual({
                mimeType: 'image/png',
                dataBase64: 'AQID',
                byteLength: 3,
            })
            expect(authorization).toBe(`Bearer ${TEST_API_TOKEN}`)
            expect(requestedPath).toBe(`/api/v1.0/files/image/${threadId}/${uploadId}`)
            expect(requestedSearch).toBe('')
        })

        it('rejects invalid upload IDs before making a request', async () => {
            let handlerCalled = false
            server.use(
                http.get(apiUrl('api/v1.0/files/image/*'), () => {
                    handlerCalled = true
                    return HttpResponse.json({})
                }),
            )
            await expect(
                client.readImage('https://example.com/image', generateId()),
            ).rejects.toThrow('invalid uploadId')
            expect(handlerCalled).toBe(false)
        })

        it('rejects invalid thread IDs before making a request', async () => {
            let handlerCalled = false
            server.use(
                http.get(apiUrl('api/v1.0/files/image/*'), () => {
                    handlerCalled = true
                    return HttpResponse.json({})
                }),
            )
            await expect(client.readImage(generateId(), 'not-a-thread')).rejects.toThrow(
                'invalid threadId',
            )
            expect(handlerCalled).toBe(false)
        })

        it('rejects an unsupported image type from the backend', async () => {
            const uploadId = generateId()
            const threadId = generateId()
            server.use(
                http.get(apiUrl(`api/v1.0/files/image/${threadId}/${uploadId}`), () =>
                    HttpResponse.json({
                        mime_type: 'text/html',
                        data_base64: 'AQID',
                        byte_length: 3,
                    }),
                ),
            )

            await expect(client.readImage(uploadId, threadId)).rejects.toThrow(/mimeType/)
        })

        it('rejects malformed base64 from the backend', async () => {
            const uploadId = generateId()
            const threadId = generateId()
            server.use(
                http.get(apiUrl(`api/v1.0/files/image/${threadId}/${uploadId}`), () =>
                    HttpResponse.json({
                        mime_type: 'image/png',
                        data_base64: 'A',
                        byte_length: 1,
                    }),
                ),
            )

            await expect(client.readImage(uploadId, threadId)).rejects.toThrow(/dataBase64/)
        })
    })

    describe('upload', () => {
        it('uploads a Buffer with the canonical multipart fields', async () => {
            let capturedForm: FormData | undefined
            let capturedAuth: string | null = null
            let capturedContentType: string | null = null

            server.use(
                http.post(UPLOAD_URL, async ({ request }) => {
                    capturedAuth = request.headers.get('Authorization')
                    capturedContentType = request.headers.get('Content-Type')
                    capturedForm = await request.formData()
                    return HttpResponse.json(mockAttachmentResponse)
                }),
            )

            const result = await client.upload({
                workspaceId: mockWorkspace.id,
                file: Buffer.from('hello world'),
                fileName: 'diagram.png',
            })

            expect(capturedAuth).toBe(`Bearer ${TEST_API_TOKEN}`)
            // multipart boundary content-type, never application/json
            expect(capturedContentType).toContain('multipart/form-data')

            const file = capturedForm?.get('file')
            expect(file).toBeInstanceOf(Blob)
            expect(capturedForm?.get('workspace_id')).toBe(String(mockWorkspace.id))
            expect(capturedForm?.get('file_name')).toBe('diagram.png')
            expect(capturedForm?.get('file_size')).toBe('11')
            expect(capturedForm?.get('underlying_type')).toBe('image/png')
            // A valid ID is generated when none is supplied.
            const attachmentId = capturedForm?.get('attachment_id')
            expect(isValidUuidV7Base58(attachmentId)).toBe(true)

            // Response is camel-cased and validated.
            expect(result.attachmentId).toBe('abc-123')
            expect(result.fileName).toBe('diagram.png')
            expect(result.url).toBe('https://comms.todoist.com/attachments/abc-123/diagram.png')
        })

        it('uses a caller-supplied attachmentId', async () => {
            let capturedForm: FormData | undefined
            const callerId = generateId()

            server.use(
                http.post(UPLOAD_URL, async ({ request }) => {
                    capturedForm = await request.formData()
                    return HttpResponse.json({
                        ...mockAttachmentResponse,
                        attachment_id: callerId,
                    })
                }),
            )

            const result = await client.upload({
                workspaceId: mockWorkspace.id,
                file: Buffer.from('data'),
                fileName: 'notes.txt',
                attachmentId: callerId,
            })

            expect(capturedForm?.get('attachment_id')).toBe(callerId)
            expect(result.attachmentId).toBe(callerId)
        })

        it('uploads a File and infers the file name and type', async () => {
            let capturedForm: FormData | undefined

            server.use(
                http.post(UPLOAD_URL, async ({ request }) => {
                    capturedForm = await request.formData()
                    return HttpResponse.json(mockAttachmentResponse)
                }),
            )

            const blob = new File([new Uint8Array([1, 2, 3, 4])], 'photo.jpg', {
                type: 'image/jpeg',
            })

            await client.upload({ workspaceId: mockWorkspace.id, file: blob })

            expect(capturedForm?.get('file_name')).toBe('photo.jpg')
            expect(capturedForm?.get('file_size')).toBe('4')
            expect(capturedForm?.get('underlying_type')).toBe('image/jpeg')
        })

        it('uploads a plain Blob (non-File) and falls back to a default name', async () => {
            let capturedForm: FormData | undefined

            server.use(
                http.post(UPLOAD_URL, async ({ request }) => {
                    capturedForm = await request.formData()
                    return HttpResponse.json(mockAttachmentResponse)
                }),
            )

            // A bare Blob has no `name`, so the helper falls back to `upload` and
            // infers the type from the Blob's own `type`.
            const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' })

            await client.upload({ workspaceId: mockWorkspace.id, file: blob })

            expect(capturedForm?.get('file')).toBeInstanceOf(Blob)
            expect(capturedForm?.get('file_name')).toBe('upload')
            expect(capturedForm?.get('underlying_type')).toBe('image/png')
        })

        it('honors an explicit contentType override', async () => {
            let capturedForm: FormData | undefined

            server.use(
                http.post(UPLOAD_URL, async ({ request }) => {
                    capturedForm = await request.formData()
                    return HttpResponse.json(mockAttachmentResponse)
                }),
            )

            // `data.bin` would infer application/octet-stream; the override wins.
            await client.upload({
                workspaceId: mockWorkspace.id,
                file: new Uint8Array([1, 2, 3]),
                fileName: 'data.bin',
                contentType: 'text/csv',
            })

            expect(capturedForm?.get('underlying_type')).toBe('text/csv')
        })

        it('uploads a Uint8Array', async () => {
            let capturedForm: FormData | undefined

            server.use(
                http.post(UPLOAD_URL, async ({ request }) => {
                    capturedForm = await request.formData()
                    return HttpResponse.json(mockAttachmentResponse)
                }),
            )

            await client.upload({
                workspaceId: mockWorkspace.id,
                file: new Uint8Array([1, 2, 3]),
                fileName: 'bytes.bin',
            })

            expect(capturedForm?.get('file')).toBeInstanceOf(Blob)
            expect(capturedForm?.get('file_name')).toBe('bytes.bin')
            expect(capturedForm?.get('file_size')).toBe('3')
            expect(capturedForm?.get('underlying_type')).toBe('application/octet-stream')
        })

        it('throws when uploading raw bytes without a fileName', async () => {
            await expect(
                // @ts-expect-error — the discriminated union requires `fileName` for raw
                // bytes at compile time; this asserts the runtime guard still fires.
                client.upload({ workspaceId: mockWorkspace.id, file: Buffer.from('x') }),
            ).rejects.toThrow('fileName is required when uploading bytes or a stream')
        })

        it('rejects an invalid attachmentId before sending the request', async () => {
            let handlerCalled = false

            server.use(
                http.post(UPLOAD_URL, () => {
                    handlerCalled = true
                    return HttpResponse.json(mockAttachmentResponse)
                }),
            )

            await expect(
                client.upload({
                    workspaceId: mockWorkspace.id,
                    file: Buffer.from('x'),
                    fileName: 'notes.txt',
                    attachmentId: 'not-a-valid-id',
                }),
            ).rejects.toThrow(/invalid attachmentId/)

            expect(handlerCalled).toBe(false)
        })
    })
})
