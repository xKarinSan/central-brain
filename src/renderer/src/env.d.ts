/// <reference types="vite/client" />

/** True only in the web sandbox build (vite.sandbox.config.ts); the Electron app sets it false. */
declare const __SANDBOX__: boolean
/** The app version and commit shown by the sandbox's feedback button. Sandbox build only. */
declare const __APP_VERSION__: string
declare const __COMMIT__: string
