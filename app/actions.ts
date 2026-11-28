"use server";

import {
  SERVICES, SLOTS, book, countCall, freeSlots, validateDate,
  type FieldError, type Service,
} from "@/lib/clinic";

export type AvailabilityResult =
  | { status: "idle" }
  | { status: "ok"; service: string; date: string; freeSlots: string[] }
  | { status: "error"; errors: FieldError[] };

export async function checkAvailability(
  _prev: AvailabilityResult,
  fd: FormData,
): Promise<AvailabilityResult> {
  countCall("checkAvailability");
  const service = String(fd.get("service") ?? "");
  const date = String(fd.get("date") ?? "");
  const errors: FieldError[] = [];
  if (!(service in SERVICES)) errors.push({ field: "service", message: "Unknown service" });
  const dateErr = validateDate(date);
  if (dateErr) errors.push(dateErr);
  if (errors.length) return { status: "error", errors };
  return { status: "ok", service: SERVICES[service as Service], date, freeSlots: freeSlots(date) };
}

export type BookingResult =
  | { status: "idle" }
  | { status: "booked"; confirmation: string; service: string; date: string; time: string }
  | { status: "error"; errors: FieldError[]; alternatives?: string[] };

export async function bookAppointment(
  _prev: BookingResult,
  fd: FormData,
): Promise<BookingResult> {
  countCall("bookAppointment");
  const name = String(fd.get("name") ?? "").trim();
  const email = String(fd.get("email") ?? "").trim();
  const service = String(fd.get("service") ?? "");
  const date = String(fd.get("date") ?? "");
  const time = String(fd.get("time") ?? "");

  const errors: FieldError[] = [];
  if (name.length < 2) errors.push({ field: "name", message: "Enter the patient's full name" });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) errors.push({ field: "email", message: "Enter a valid email" });
  if (!(service in SERVICES)) errors.push({ field: "service", message: "Unknown service" });
  if (!(SLOTS as readonly string[]).includes(time)) errors.push({ field: "time", message: "Pick one of the listed slots" });
  const dateErr = validateDate(date);
  if (dateErr) errors.push(dateErr);
  if (errors.length) return { status: "error", errors };

  const free = freeSlots(date);
  if (!free.includes(time)) {
    return {
      status: "error",
      errors: [{ field: "time", message: `${time} on ${date} is already booked` }],
      alternatives: free.slice(0, 3),
    };
  }
  book(date, time);
  return {
    status: "booked",
    confirmation: `PHY-${date.replaceAll("-", "")}-${time.replace(":", "")}`,
    service: SERVICES[service as Service],
    date,
    time,
  };
}
