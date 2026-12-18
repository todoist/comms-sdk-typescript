/**
 * Converts keys between the API's snake_case and the SDK's camelCase, deeply.
 * Only plain objects and arrays are walked, and a key with any non-ASCII
 * character, such as an emoji in a reactions map, is data and kept as it is.
 *
 * @internal
 */
export { camelCaseKeys, snakeCaseKeys } from '@todoist/sdk-core'
