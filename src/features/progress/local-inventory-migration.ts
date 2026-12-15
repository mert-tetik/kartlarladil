export function shouldMigrateLocalInventoryOnAccountReady(input: {
  userId: string;
  ownerUserId: string | null;
  localCardCount: number;
  migrationCompleted: boolean;
}) {
  if (!input.userId || input.localCardCount <= 0) return false;

  // Guest cards can be added after this account's original one-time migration.
  // They still need merging when the user signs in again.
  return !input.migrationCompleted || input.ownerUserId === null;
}
