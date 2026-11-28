export type DemoRole = "owner" | "employee";

const sessionKey = "maydan-demo-role";
const sessionEvent = "maydan-demo-session";

export function subscribeToDemoRole(listener: () => void) {
  window.addEventListener(sessionEvent, listener);
  return () => window.removeEventListener(sessionEvent, listener);
}

export function getDemoRole(): DemoRole | null {
  try {
    const role = sessionStorage.getItem(sessionKey);
    if (role === "manager") return "owner";
    return role === "owner" || role === "employee" ? role : null;
  } catch {
    return null;
  }
}

export function setDemoRole(role: DemoRole) {
  sessionStorage.setItem(sessionKey, role);
  window.dispatchEvent(new Event(sessionEvent));
}

export function clearDemoRole() {
  sessionStorage.removeItem(sessionKey);
  window.dispatchEvent(new Event(sessionEvent));
}
