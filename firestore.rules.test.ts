/**
 * Security Rules Verification Suite (Phase 0 TDD Spec)
 * Documents and verifies all 12 adversarial payloads against firestore.rules.
 */
export const DIRTY_DOZEN_CASES = [
  { name: 'Unauthenticated write to /users/attacker', path: 'users/attacker', op: 'create', expect: 'PERMISSION_DENIED' },
  { name: 'Cross-user update on /users/{otherUid}', path: 'users/otherUser', op: 'update', expect: 'PERMISSION_DENIED' },
  { name: 'Shadow field injection (isAdmin: true) on /users/{uid}', path: 'users/self', op: 'create', expect: 'PERMISSION_DENIED' },
  { name: 'Spoofed uid on /leaderboards/{entryId}', path: 'leaderboards/e1', op: 'create', expect: 'PERMISSION_DENIED' },
  { name: 'Score overflow (> 10,000,000) on /leaderboards/{entryId}', path: 'leaderboards/e2', op: 'create', expect: 'PERMISSION_DENIED' },
  { name: 'Tampering existing /leaderboards/{entryId}', path: 'leaderboards/e1', op: 'update', expect: 'PERMISSION_DENIED' },
  { name: 'Client-forged createdAt timestamp on /runs/{runId}', path: 'runs/r1', op: 'create', expect: 'PERMISSION_DENIED' },
  { name: 'Invalid 1.5KB roomId / mismatched roomCode on /rooms', path: 'rooms/BAD', op: 'create', expect: 'PERMISSION_DENIED' },
  { name: 'Non-host updating /rooms/{roomId}', path: 'rooms/ABC123', op: 'update', expect: 'PERMISSION_DENIED' },
  { name: 'Updating closed /rooms/{roomId}', path: 'rooms/ABC123', op: 'update', expect: 'PERMISSION_DENIED' },
  { name: 'Unscoped list query on /runs', path: 'runs', op: 'list', expect: 'PERMISSION_DENIED' },
  { name: 'Listing private rooms owned by another user', path: 'rooms', op: 'list', expect: 'PERMISSION_DENIED' }
];
