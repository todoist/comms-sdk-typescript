import camelcase from 'camelcase'

function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isArray(value: unknown): value is unknown[] {
    return Array.isArray(value)
}

function toSnakeCase(str: string): string {
    return str
        .replace(/([A-Z])/g, '_$1')
        .toLowerCase()
        .replace(/^_/, '')
}

/**
 * API field names are ASCII, so a key with any other character is data, such as
 * an emoji in a reactions map, and is kept as received. Camel-casing it would
 * lowercase its first letter, which turns `Ⓜ️` into `ⓜ️`, an emoji the API does
 * not accept back.
 */
function isDataKey(key: string): boolean {
    return /[\u0080-\u{10FFFF}]/u.test(key)
}

/**
 * @internal
 */
export function camelCaseKeys(obj: unknown): unknown {
    if (isArray(obj)) {
        return obj.map(camelCaseKeys)
    }

    if (isObject(obj)) {
        const result: Record<string, unknown> = {}
        for (const [key, value] of Object.entries(obj)) {
            const camelKey = isDataKey(key) ? key : camelcase(key)
            result[camelKey] = camelCaseKeys(value)
        }
        return result
    }

    return obj
}

/**
 * @internal
 */
export function snakeCaseKeys(obj: unknown): unknown {
    if (isArray(obj)) {
        return obj.map(snakeCaseKeys)
    }

    if (isObject(obj)) {
        const result: Record<string, unknown> = {}
        for (const [key, value] of Object.entries(obj)) {
            const snakeKey = toSnakeCase(key)
            result[snakeKey] = snakeCaseKeys(value)
        }
        return result
    }

    return obj
}
