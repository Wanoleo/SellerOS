# Legacy seller-reply encryption preparation

`api.security.reply_migration.prepare_reply_encryption` is a pure read-only
planner. It has no repository, credential loading, command-line entry point or
write/apply operation. It does not upgrade any stored records.

Supply a complete, authorized snapshot of one seller's current conversation and
up to 100 conversation replay snapshots as `ConversationSnapshot` objects, plus
the already-configured `SealedTextVault`. The helper validates tenant, customer,
conversation, creation time, version, reply prefix and latest-response bindings
before creating replacement copies. Existing ciphertext must decrypt under the
same tenant/conversation/reply scope. Missing/mismatched copies fail closed.

Legacy human reply text is encrypted with the same envelope as new takeover
replies. Latest-response markers are updated in replacement copies. Reply IDs,
versions, timestamps, agent replies and retention tombstones are preserved.
Source objects are immutable and remain unchanged. Plan and snapshot repr output
excludes conversation bodies; replacement contents still require private handling.

This planner cannot prove the caller supplied every replay document. It cannot
establish backup coverage, legal retention policy or production readiness. Never
apply replacements through ordinary conversation updates, which remain append-only.

Before a reviewer implements or authorizes a writer:

1. Read the tenant through an authenticated owner/operator path; require a bounded
   replay query and fail on overflow, rather than truncating the snapshot.
2. Arrange a verified private backup and isolated restore rehearsal. Review the
   retention policy and any stale replay that conflicts with current tombstones.
3. Recheck the exact source contents, versions, replay digests and immutable
   metadata in the eventual transaction; a prepared plan is not a freshness token.
4. Preserve replay request digests and historical versions. Record migration
   metadata in append-only audit entries without text, keys or ciphertext.
5. Prove Firestore conflict/retry, restart, wrong-key, stale-plan and rollback
   behavior against synthetic emulator data before any real-data operation.

No backup, restore rehearsal, migration execution or independent approval is
claimed by this local helper. Legacy stored plaintext remains a real-user blocker.
