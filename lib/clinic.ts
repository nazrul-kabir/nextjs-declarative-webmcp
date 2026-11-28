import "server-only";

export const SERVICES = {
  "initial-assessment": "Initial assessment (60 min)",
  "follow-up": "Follow-up session (30 min)",
  "sports-massage": "Sports massage (45 min)",
} as const;
export type Service = keyof typeof SERVICES;

export const SLOTS = [
  "09:00", "09:30", "10:00", "10:30", "11:00", "11:30",
  "13:00", "13:30", "14:00", "14:30", "15:00", "15:30",
] as const;

type Store = { booked: Set<string>; calls: Record<string, number> };
const g = globalThis as unknown as { __clinic?: Store };
const store: Store = (g.__clinic ??= { booked: new Set(), calls: {} });

export function countCall(name: string) {
  store.calls[name] = (store.calls[name] ?? 0) + 1;
}
export function stats() {
  return { calls: store.calls, bookings: [...store.booked] };
}

export type FieldError = { field: string; message: string };

function isSeedBooked(date: string, time: string) {
  // Deterministic "busy" clinic: 10:00 and 14:00 are always taken.
  return time === "10:00" || time === "14:00";
}
const key = (d: string, t: string) => `${d} ${t}`;

export function freeSlots(date: string): string[] {
  return SLOTS.filter((t) => !isSeedBooked(date, t) && !store.booked.has(key(date, t)));
}

export function validateDate(date: string): FieldError | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { field: "date", message: "Use YYYY-MM-DD" };
  const d = new Date(date + "T12:00:00Z");
  const today = new Date(new Date().toISOString().slice(0, 10) + "T12:00:00Z");
  if (d < today) return { field: "date", message: "Date is in the past" };
  const day = d.getUTCDay();
  if (day === 0 || day === 6) return { field: "date", message: "Clinic is closed on weekends" };
  return null;
}

export function book(date: string, time: string) {
  store.booked.add(key(date, time));
}
