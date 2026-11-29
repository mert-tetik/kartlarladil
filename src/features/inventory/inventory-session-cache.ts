export function isInventorySnapshotSafeForSession(input: {
  sessionReady: boolean;
  userId: string | null;
  ownerUserId: string | null;
  hasInventoryCards: boolean;
}): boolean {
  // Guest-owned local state is safe to render while Supabase restores the
  // session. Account-owned state stays hidden until the real user ID is
  // confirmed; local ownership metadata is not an authorization signal.
  if (!input.sessionReady) {
    return input.userId === null && input.ownerUserId === null;
  }
  if (!input.userId) return input.ownerUserId === null;

  return input.ownerUserId === input.userId || (input.ownerUserId === null && input.hasInventoryCards);
}

export function shouldClearInventoryForSession(input: {
  sessionReady: boolean;
  userId: string | null;
  ownerUserId: string | null;
}): boolean {
  return input.sessionReady && input.userId === null && input.ownerUserId !== null;
}
