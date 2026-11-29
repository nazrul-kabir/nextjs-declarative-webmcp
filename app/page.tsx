import { SERVICES, SLOTS } from "@/lib/clinic";
import { AvailabilityForm, BookingForm } from "./forms";

export default function Page() {
  return (
    <main>
      <h1>Kallio Physio</h1>
      <p className="lead">Book a physiotherapy appointment. Agents can use these forms as WebMCP tools.</p>
      <p className="notice">
        Demo clinic for a blog post. Bookings are fake and reset often. Please don&apos;t enter real personal details.
      </p>
      <div className="grid">
        <AvailabilityForm services={SERVICES} slots={SLOTS} />
        <BookingForm services={SERVICES} slots={SLOTS} />
      </div>
      <p className="source">
        Source code and test results:{" "}
        <a href="https://github.com/nazrul-kabir/nextjs-declarative-webmcp">
          github.com/nazrul-kabir/nextjs-declarative-webmcp
        </a>
      </p>
    </main>
  );
}
