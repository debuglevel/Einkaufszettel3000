/**
 * Temporary pairing secret placeholder (SPEC §15 temporary pairing, phases 3–9).
 *
 * Until Phase 10 introduces the control chain, there is exactly one default
 * group, accepted on every device. It is replaced by `groupId = SHA-256(secret)`
 * in Phase 3 and removed entirely in Phase 10.
 */
export const TEMPORARY_GROUP_ID = 'default-group'

