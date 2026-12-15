type Listener = () => void;

let viteRuntimeActive = false;
// Start permissively. `navigator.onLine` is only a hint and can be false in
// WebView even while the app can reach the internet; the guard verifies it
// before deciding that the user is offline.
let online = true;
const listeners = new Set<Listener>();

export function activateViteOfflineRuntime() {
  viteRuntimeActive = true;
}

export function isViteOfflineRuntimeActive() {
  return viteRuntimeActive;
}

export function isViteNetworkOnline() {
  return online;
}

export function isViteOffline() {
  return viteRuntimeActive && !online;
}

export function setViteNetworkOnline(nextOnline: boolean) {
  if (online === nextOnline) return;
  online = nextOnline;
  listeners.forEach((listener) => listener());
}

export function subscribeViteNetworkStatus(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
