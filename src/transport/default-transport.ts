/**
 * Closes the connections the default transport keeps open between requests,
 * so a short-lived process can exit straight away. A later request opens new
 * ones. The transport is sdk-core's, shared by every `CommsApi`, the OAuth
 * helpers and any other SDK built on `@todoist/sdk-core` in the process.
 */
export { closeDefaultTransports as closeDefaultDispatcher } from '@todoist/sdk-core'
