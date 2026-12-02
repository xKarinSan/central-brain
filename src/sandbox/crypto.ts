/** `crypto` for the browser: the services only use randomUUID. */
export const randomUUID = (): string => globalThis.crypto.randomUUID()
