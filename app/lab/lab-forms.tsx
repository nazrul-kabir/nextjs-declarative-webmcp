"use client";

import { useActionState } from "react";
import { checkAvailability, type AvailabilityResult } from "../actions";

const idle: AvailabilityResult = { status: "idle" };

export function LabForms() {
  const [state, formAction] = useActionState(checkAvailability, idle);
  // Bypass our own typing on purpose to see what React does with boolean true.
  const boolAttr = { toolautosubmit: true } as object;
  return (
    <>
      <form id="bool" toolname="lab_bool" tooldescription="JSX boolean toolautosubmit" {...boolAttr}>
        <input name="q" />
      </form>
      <form id="empty" toolname="lab_empty" tooldescription="toolautosubmit as empty string" toolautosubmit="">
        <input name="q" />
      </form>
      {/* Server Action only: no onSubmit, no respondWith. What does the agent get back? */}
      <form id="action-only" action={formAction} toolname="lab_action_only"
        tooldescription="Server Action without respondWith" toolautosubmit="">
        <input name="service" defaultValue="follow-up" />
        <input name="date" />
        <pre data-testid="action-only-result">{JSON.stringify(state)}</pre>
      </form>
    </>
  );
}
