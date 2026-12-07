"use client";

import type { FormEvent } from "react";

/**
 * onSubmit handler for a form that also has a Server Action.
 * - Human submit: does nothing, React runs the Server Action as usual.
 * - Agent submit: cancels the Server Action submit, calls the action directly,
 *   and pipes its result back to the agent with SubmitEvent.respondWith().
 */
export function agentSubmit<R>(
  run: (fd: FormData) => Promise<R>,
  hooks: {
    onAgentResult?: (r: R) => void;
    onAgentError?: (error: unknown) => void;
    onHumanSubmit?: () => void;
  } = {},
) {
  return (e: FormEvent<HTMLFormElement>) => {
    const native = e.nativeEvent as SubmitEvent;
    if (!native.agentInvoked || typeof native.respondWith !== "function") {
      hooks.onHumanSubmit?.();
      return;
    }
    e.preventDefault(); // also stops React from running the form's action
    const result = run(new FormData(e.currentTarget, native.submitter));
    native.respondWith(result); // must be called synchronously, inside the event
    result.then(hooks.onAgentResult, hooks.onAgentError ?? (() => {}));
  };
}
