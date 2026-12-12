# Security Specification: Ashfall Protocol

## 1. Data Invariants
1. **PlayerProfile (`/users/{userId}`)**: Strictly owned by `userId == request.auth.uid`. Contains zero PII (no email/phone). `uid` and `createdAt` are immutable after creation; `updatedAt` must equal `request.time`.
2. **LeaderboardEntry (`/leaderboards/{entryId}`)**: Publicly readable for global ranking, immutable after creation (`update` and `delete` forbidden), and creation requires `uid == request.auth.uid`, verified email (`request.auth.token.email_verified == true`), bounded integers, and `createdAt == request.time`.
3. **CoopRoom (`/rooms/{roomId}`)**: `roomId` must be a valid 6-character room code (`^[A-Z0-9]{6}$`) matching `roomCode`. `list` queries are restricted to `isPublic == true && status == 'waiting'` or `hostUid == request.auth.uid`. Only the host (`hostUid == request.auth.uid`) can update the room, and once `status == 'closed'`, no further updates are permitted.
4. **SurvivalRun (`/runs/{runId}`)**: Strictly owned by `uid == request.auth.uid`. Immutable after creation; `list` queries enforce `existing().uid == request.auth.uid`.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated write to `/users/attacker`
2. Authenticated user updating another user's `/users/{otherUid}` profile
3. Shadow field injection (`isAdmin: true` or `role: "owner"`) on `/users/{uid}`
4.Spoofed `uid` on `/leaderboards/{entryId}` (`uid != request.auth.uid`)
5. Negative or absurd overflow score (`score: 999999999` or `score: -10`) on `/leaderboards/{entryId}`
6. Updating or deleting an existing `/leaderboards/{entryId}` document
7. Client-forged timestamp (`createdAt` != `request.time`) on any collection
8. Creating a `/rooms/{roomId}` with invalid 1.5KB `roomId` or `roomCode != roomId`
9. Non-host user updating `/rooms/{roomId}` status or `playerCount`
10. Updating a `/rooms/{roomId}` whose existing `status == 'closed'`
11. Listing all `/runs` without filtering by `uid == request.auth.uid`
12. Listing private rooms (`isPublic == false`) owned by another user
