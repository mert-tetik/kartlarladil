export const CLIENT_UPDATE_REQUIRED_EVENT = "foxiesdeck:client-update-required";

export interface ClientUpdateRequirement {
  currentVersionCode: number;
  minimumVersionCode: number;
}

let requirement: ClientUpdateRequirement | null = null;
const listeners = new Set<() => void>();

export function getClientUpdateRequirement() {
  return requirement;
}

export function subscribeToClientUpdateRequirement(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function reportClientUpdateRequired(value: ClientUpdateRequirement) {
  if (!Number.isSafeInteger(value.currentVersionCode)
    || !Number.isSafeInteger(value.minimumVersionCode)
    || value.currentVersionCode < 0
    || value.minimumVersionCode <= value.currentVersionCode) {
    return false;
  }

  if (requirement
    && requirement.currentVersionCode === value.currentVersionCode
    && requirement.minimumVersionCode === value.minimumVersionCode) {
    return true;
  }

  requirement = value;
  listeners.forEach((listener) => listener());
  return true;
}
