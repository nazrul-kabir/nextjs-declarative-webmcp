// WebMCP declarative attributes + SubmitEvent additions (Chrome origin trial).
// Without this file, `tsc` rejects the tool* attributes in JSX.
import "react";

declare module "react" {
  interface FormHTMLAttributes<T> {
    toolname?: string;
    tooldescription?: string;
    /** Pass "" (empty string). React drops boolean `true` on unknown attributes. */
    toolautosubmit?: "";
  }
  interface InputHTMLAttributes<T> {
    toolparamdescription?: string;
  }
  interface SelectHTMLAttributes<T> {
    toolparamdescription?: string;
  }
  interface TextareaHTMLAttributes<T> {
    toolparamdescription?: string;
  }
  interface FieldsetHTMLAttributes<T> {
    toolparamdescription?: string;
  }
}

declare global {
  interface SubmitEvent {
    /** true when an AI agent triggered the submission */
    readonly agentInvoked?: boolean;
    /** Return a result to the agent instead of navigating. Call preventDefault() first. */
    respondWith?(result: Promise<unknown>): void;
  }
}

export {};
