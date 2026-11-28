import { SERVICES, SLOTS } from "@/lib/clinic";
import { AvailabilityForm, BookingForm } from "./forms";

export default function Page() {
  return (
    <main>
      <h1>Kallio Physio</h1>
      <p className="lead">Book a physiotherapy appointment. Agents can use these forms as WebMCP tools.</p>
      <div className="grid">
        <AvailabilityForm services={SERVICES} slots={SLOTS} />
        <BookingForm services={SERVICES} slots={SLOTS} />
      </div>
    </main>
  );
}
