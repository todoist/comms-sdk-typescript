import { z } from 'zod'

import { ENDPOINT_ATTACHMENTS, ENDPOINT_FILES } from '../consts/endpoints'
import { request } from '../transport/http-client'
import { type Attachment, AttachmentSchema } from '../types/entities'
import type { UploadAttachmentArgs } from '../types/requests'
import { uploadMultipartFile } from '../utils/multipart-upload'
import {
    isValidUuidV7Base58,
    resolveCreateId,
    resolveReferenceId,
    UuidV7Error,
} from '../utils/uuidv7'
import { BaseClient } from './base-client'

/**
 * Resolve the `attachment_id`: validate a caller-supplied value (throwing an
 * {@link UuidV7Error} that names `attachmentId` rather than the generic `id`) or
 * mint a fresh one. Wraps {@link resolveCreateId} so the error contract matches the
 * client's actual parameter.
 */
function resolveAttachmentId(attachmentId: string | undefined): string {
    if (attachmentId !== undefined && !isValidUuidV7Base58(attachmentId)) {
        throw new UuidV7Error(
            `invalid attachmentId ${JSON.stringify(attachmentId)} — use generateId() or omit \`attachmentId\` and let the SDK mint one.`,
        )
    }
    return resolveCreateId(attachmentId)
}

export const IMAGE_READ_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export type ImageReadMimeType = (typeof IMAGE_READ_MIME_TYPES)[number]
const IMAGE_READ_MAX_BYTES = 5 * 1024 * 1024
export const ImageReadResultSchema = z.object({
    mimeType: z.enum(IMAGE_READ_MIME_TYPES),
    // The API allows 5 MiB of image bytes. Base64 encodes each three-byte group
    // as four characters, including padding for the last group.
    dataBase64: z
        .string()
        .min(1)
        .max(4 * Math.ceil(IMAGE_READ_MAX_BYTES / 3))
        .base64(),
    byteLength: z.number().int().positive().max(IMAGE_READ_MAX_BYTES),
})
export type ImageReadResult = z.infer<typeof ImageReadResultSchema>
export const TextReadResultSchema = z.object({
    text: z.string(),
    byteLength: z.number().int().nonnegative(),
    truncated: z.boolean(),
})
export type TextReadResult = z.infer<typeof TextReadResultSchema>

/**
 * Client for uploading attachments and reading thread and conversation images and text files.
 *
 * Attachments are uploaded independently, then referenced by passing the returned
 * {@link Attachment} into the `attachments` array of `comments.createComment`,
 * `conversationMessages.createMessage`, and similar calls.
 */
export class AttachmentsClient extends BaseClient {
    /** Read one thread image under the caller's content scope. */
    async readImage(uploadId: string, threadId: string): Promise<ImageReadResult> {
        const id = resolveReferenceId(uploadId, 'uploadId')
        const checkedThreadId = resolveReferenceId(threadId, 'threadId')
        const response = await request<unknown>({
            httpMethod: 'GET',
            baseUri: this.getBaseUri(),
            relativePath: `${ENDPOINT_FILES}/image/${checkedThreadId}/${id}`,
            apiToken: this.apiToken,
            headers: this.headers,
            customFetch: this.customFetch,
        })
        return ImageReadResultSchema.parse(response.data)
    }

    /**
     * Read one image sent in a conversation, under the caller's messages scope.
     *
     * The caller must be a member of the conversation, and the upload must belong to it.
     *
     * @param uploadId - The upload ID of the image.
     * @param conversationId - The conversation the image was sent in.
     * @returns The image as base64, with its media type and size in bytes.
     */
    async readConversationImage(
        uploadId: string,
        conversationId: string,
    ): Promise<ImageReadResult> {
        const id = resolveReferenceId(uploadId, 'uploadId')
        const checkedConversationId = resolveReferenceId(conversationId, 'conversationId')
        const response = await request<unknown>({
            httpMethod: 'GET',
            baseUri: this.getBaseUri(),
            relativePath: `${ENDPOINT_FILES}/conversation_image/${checkedConversationId}/${id}`,
            apiToken: this.apiToken,
            headers: this.headers,
            customFetch: this.customFetch,
        })
        return ImageReadResultSchema.parse(response.data)
    }

    /**
     * Read the start of one text file attached in a thread, under the caller's content scope.
     *
     * The API returns at most 128 KiB of text and refuses a file that is not UTF-8 text.
     *
     * @param uploadId - The upload ID of the file.
     * @param threadId - The thread the file was attached in.
     * @returns The text, its size in bytes, and whether the file was longer than what was returned.
     */
    async readText(uploadId: string, threadId: string): Promise<TextReadResult> {
        const id = resolveReferenceId(uploadId, 'uploadId')
        const checkedThreadId = resolveReferenceId(threadId, 'threadId')
        const response = await request<unknown>({
            httpMethod: 'GET',
            baseUri: this.getBaseUri(),
            relativePath: `${ENDPOINT_FILES}/text/${checkedThreadId}/${id}`,
            apiToken: this.apiToken,
            headers: this.headers,
            customFetch: this.customFetch,
        })
        return TextReadResultSchema.parse(response.data)
    }

    /**
     * Read the start of one text file sent in a conversation, under the caller's messages scope.
     *
     * The caller must be a member of the conversation, and the upload must belong to it.
     * The API returns at most 128 KiB of text and refuses a file that is not UTF-8 text.
     *
     * @param uploadId - The upload ID of the file.
     * @param conversationId - The conversation the file was sent in.
     * @returns The text, its size in bytes, and whether the file was longer than what was returned.
     */
    async readConversationText(uploadId: string, conversationId: string): Promise<TextReadResult> {
        const id = resolveReferenceId(uploadId, 'uploadId')
        const checkedConversationId = resolveReferenceId(conversationId, 'conversationId')
        const response = await request<unknown>({
            httpMethod: 'GET',
            baseUri: this.getBaseUri(),
            relativePath: `${ENDPOINT_FILES}/conversation_text/${checkedConversationId}/${id}`,
            apiToken: this.apiToken,
            headers: this.headers,
            customFetch: this.customFetch,
        })
        return TextReadResultSchema.parse(response.data)
    }

    /**
     * Uploads a file and returns the created {@link Attachment}.
     *
     * Mirrors the canonical multipart upload: `POST /attachments/upload` with the `file`
     * binary plus `workspace_id`, `file_name`, `file_size`, `attachment_id`, and
     * `underlying_type` form fields.
     *
     * @param args - The file to upload and optional metadata.
     * @returns The created attachment, ready to attach to a comment or message.
     *
     * @example
     * ```typescript
     * import { readFile } from 'node:fs/promises'
     *
     * const attachment = await api.attachments.upload({
     *   workspaceId: 12345,
     *   file: await readFile('./diagram.png'),
     *   fileName: 'diagram.png',
     * })
     *
     * await api.comments.createComment({
     *   threadId: '7YpL3oZ4kZ9vP7Q1tR2sX3z',
     *   content: 'See attached',
     *   attachments: [attachment],
     * })
     * ```
     */
    async upload(args: UploadAttachmentArgs): Promise<Attachment> {
        const data = await uploadMultipartFile<unknown>({
            baseUrl: this.getBaseUri(),
            authToken: this.apiToken,
            endpoint: `${ENDPOINT_ATTACHMENTS}/upload`,
            file: args.file,
            fileName: args.fileName,
            contentType: args.contentType,
            additionalFields: {
                workspace_id: args.workspaceId,
                attachment_id: resolveAttachmentId(args.attachmentId),
            },
            headers: this.headers,
            customFetch: this.customFetch,
        })

        return AttachmentSchema.parse(data)
    }
}
