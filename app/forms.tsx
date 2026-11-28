"use client";

import { useActionState, useState } from "react";
import {
  bookAppointment, checkAvailability,
  type AvailabilityResult, type BookingResult,
} from "./actions";
import { agentSubmit } from "./agent-submit";

type Props = { services: Record<string, string>; slots: readonly string[] };

const idleA: AvailabilityResult = { status: "idle" };
const idleB: BookingResult = { status: "idle" };

/** Read-only lookup: uncontrolled inputs, safe to autosubmit. */
export function AvailabilityForm({ services }: Props) {
  const [state, formAction, pending] = useActionState(checkAvailability, idleA);
  const [agentResult, setAgentResult] = useState<AvailabilityResult | null>(null);
  const shown = agentResult ?? state;

  return (
    <form
      id="availability"
      action={formAction}
      onSubmit={agentSubmit((fd) => checkAvailability(idleA, fd), {
        onAgentResult: setAgentResult,
        onHumanSubmit: () => setAgentResult(null),
      })}
      toolname="check_availability"
      tooldescription="Lists free appointment slots for a physiotherapy service on a given weekday. Read-only: does not book anything."
      toolautosubmit=""
    >
      <h2>Check availability</h2>
      <label>
        Service
        <select name="service" required defaultValue="">
          <option value="" disabled>Choose…</option>
          {Object.entries(services).map(([v, label]) => (
            <option key={v} value={v}>{label}</option>
          ))}
        </select>
      </label>
      <label>
        Date
        <input type="date" name="date" required
          toolparamdescription="Appointment date as YYYY-MM-DD. Clinic is open Monday to Friday." />
      </label>
      <button type="submit" disabled={pending}>Show free slots</button>
      <Result data-testid="availability-result" value={shown} />
    </form>
  );
}

/** Commits a booking: controlled inputs, NO autosubmit, the user confirms. */
export function BookingForm({ services, slots }: Props) {
  const [state, formAction, pending] = useActionState(bookAppointment, idleB);
  const [agentResult, setAgentResult] = useState<BookingResult | null>(null);
  const [values, setValues] = useState({ name: "", email: "", service: "", date: "", time: "" });
  const [renders, setRenders] = useState(0);
  const set = (k: keyof typeof values) =>
    (e: { target: { value: string } }) => setValues((v) => ({ ...v, [k]: e.target.value }));
  const shown = agentResult ?? state;

  return (
    <form
      id="booking"
      action={formAction}
      onSubmit={agentSubmit((fd) => bookAppointment(idleB, fd), {
        onAgentResult: setAgentResult,
        onHumanSubmit: () => setAgentResult(null),
      })}
      toolname="book_appointment"
      tooldescription="Books a physiotherapy appointment for the user. The user reviews the details and confirms before it is sent."
    >
      <h2>Book an appointment</h2>
      <label>
        Full name
        <input name="name" required autoComplete="name" value={values.name} onChange={set("name")} />
      </label>
      <label>
        Email
        <input type="email" name="email" required autoComplete="email" value={values.email} onChange={set("email")}
          toolparamdescription="Where the confirmation is sent." />
      </label>
      <label>
        Service
        <select name="service" required value={values.service} onChange={set("service")}>
          <option value="" disabled>Choose…</option>
          {Object.entries(services).map(([v, label]) => (
            <option key={v} value={v}>{label}</option>
          ))}
        </select>
      </label>
      <label>
        Date
        <input type="date" name="date" required value={values.date} onChange={set("date")}
          toolparamdescription="Appointment date as YYYY-MM-DD, Monday to Friday." />
      </label>
      <label>
        Time
        <select name="time" required value={values.time} onChange={set("time")}>
          <option value="" disabled>Choose…</option>
          {slots.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </label>
      <button type="submit" disabled={pending}>Confirm booking</button>
      <button type="button" data-testid="rerender" onClick={() => setRenders((n) => n + 1)}>
        Re-render ({renders})
      </button>
      <output data-testid="react-state">{JSON.stringify(values)}</output>
      <Result data-testid="booking-result" value={shown} />
    </form>
  );
}

function Result({ value, ...rest }: { value: { status: string }; "data-testid": string }) {
  if (value.status === "idle") return <pre {...rest} hidden />;
  return <pre {...rest} className={`result ${value.status}`}>{JSON.stringify(value, null, 2)}</pre>;
}
