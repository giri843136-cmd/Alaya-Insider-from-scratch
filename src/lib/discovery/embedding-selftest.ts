/**
 * MOVED — see `embeddingSelfTest` in `src/lib/discovery/provider.ts`.
 *
 * This module used to implement the self-test itself, which meant importing the
 * provider's key and cache helpers from outside the fence. The import-boundary
 * guard refuses that by design: the ONLY module allowed to touch the model client
 * or the vector cache is the fenced provider, and the rule exists so an injection
 * surface cannot be opened by accident.
 *
 * The honest response to a guard that catches you is to move the code, never to add
 * yourself to its allowlist — so the implementation now lives where the cache does,
 * and this module is only the door the admin route reaches for.
 */
export { embeddingSelfTest } from './provider';
export type { SelfTestStep, SelfTestReport } from './provider';
