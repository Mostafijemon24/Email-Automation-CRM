export const TRANSITIONS: Record<string, string[]> = {
  new: ["contacted", "followup", "interested", "closed"],
  contacted: ["followup", "interested", "appointment", "closed", "notconv"],
  followup: ["contacted", "interested", "appointment", "closed", "notconv"],
  interested: ["appointment", "converted", "followup", "closed", "notconv"],
  appointment: ["converted", "followup", "interested", "notconv", "closed"],
  converted: [],
  notconv: ["followup"],
  closed: ["followup"],
};

export function canTransition(fromKey: string, toKey: string): boolean {
  if (fromKey === toKey) return true;
  return (TRANSITIONS[fromKey] || []).includes(toKey);
}

export function assertTransition(fromKey: string, toKey: string) {
  if (!canTransition(fromKey, toKey)) {
    throw new Error(`Cannot change status from ${fromKey} to ${toKey}`);
  }
}

export const TERMINAL_KEYS = ["converted", "notconv", "closed"];

export function isTerminalKey(key: string) {
  return TERMINAL_KEYS.includes(key);
}

export function allowedTransitions(fromKey: string): string[] {
  return [...(TRANSITIONS[fromKey] || [])];
}

export function canConvertFrom(fromKey: string) {
  return allowedTransitions(fromKey).includes("converted");
}

export function canCloseFrom(fromKey: string) {
  return allowedTransitions(fromKey).includes("closed");
}

export function canReopenFrom(fromKey: string) {
  return ["closed", "notconv"].includes(fromKey) && allowedTransitions(fromKey).includes("followup");
}

export function canScheduleAppointmentFrom(fromKey: string) {
  return fromKey === "appointment" || fromKey === "converted" || allowedTransitions(fromKey).includes("appointment");
}
