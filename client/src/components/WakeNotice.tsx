import type { WakeStatus } from "../hooks/useServerWake";

export const WAKE_MESSAGE =
  "The server was asleep and is starting up. This can take up to a minute. You can keep typing.";
export const WAKE_FAILED_MESSAGE =
  "The server isn't responding yet. It may still be starting up. Please try again in a moment.";

/** Shown only while the free-tier backend is waking up, so the wait isn't a mystery. */
const WakeNotice = ({ status }: { status: WakeStatus }) => {
  if (status !== "waking") return null;
  return (
    <p
      role="status"
      className="text-relay-ink-subtle text-sm text-center mb-4 bg-relay-accent/5
                 border border-relay-accent/20 rounded-xl px-3 py-2"
    >
      {WAKE_MESSAGE}
    </p>
  );
};

export default WakeNotice;
