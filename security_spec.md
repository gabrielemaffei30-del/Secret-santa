# Security Specification – Secret Santa Firestore Rules

## 1. Data Invariants
1. **Single Self-Registration Per User**: A non-admin authenticated user (`request.auth.uid`) can only create `/participants/{uid}` where the document ID equals `request.auth.uid` and `ownerUid == request.auth.uid`, and can only do so while `publicEvents/main.registrations_open == true` and `draw_completed == false`.
2. **Strict Assignment Secrecy**: Only the administrator or the verified participant assigned as the giver (`participantId == request.auth.uid` or linked via `userLinks/{uid}`) can `get` `/assignments/{participantId}`. Listing `/assignments` is restricted strictly to `isAdmin()`.
3. **No Self-Assignment**: `assignments/{participantId}` enforces `recipientId != participantId` and `participantId == docId`.
4. **PII & Credential Isolation**: Participant `email`, `personal_code`, and `access_token` live exclusively in `/participants/{participantId}/private/secret`, readable only by the owning user or admin.
5. **Unenumerable Claim Tokens**: `/claimTokens/{tokenHash}` forbids `list` (`allow list: if false`) and allows claiming only once (`claimedByUid == null` -> `request.auth.uid`).
6. **Wishlist Privacy**: `/wishlists/{participantId}` is readable only by the owner, the single giver assigned to `participantId`, or the administrator.
7. **Server-Side Temporal Integrity**: All `createdAt` / `updatedAt` timestamps must equal `request.time`, and `createdAt` is immutable on updates.

## 2. "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read of `/assignments/userA` (`request.auth == null`).
2. Authenticated User B reading `/assignments/userA`.
3. Authenticated User A listing `/assignments` (`list` query).
4. Authenticated User A reading `/participants/userB/private/secret` (PII/code leak).
5. Authenticated User A registering a second person at `/participants/fakeFriendId` (`participantId != request.auth.uid`).
6. Authenticated User A injecting `"isAdmin": true` ghost field into `/participants/userA`.
7. Authenticated User A modifying `publicEvents/main.draw_completed` or `budget_max`.
8. Unverified email user (`email_verified: false`) attempting any write or admin action.
9. Spoofed timestamp (`createdAt != request.time`) on `/participants/userA`.
10. Self-assignment write (`participantId == recipientId`) on `/assignments/userA`.
11. Authenticated User A listing `/claimTokens` to scrape invite hashes.
12. Authenticated User B reading `/wishlists/userC` when User B is assigned to User D (not User C).
