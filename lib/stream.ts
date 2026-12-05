// Browser side of the streamed review (POST /api/analyze with Accept: application/x-ndjson):
// one JSON object per line, step events while the agent works, then a single done line.
import type { StepEvent } from "./agent";

export type Done = { status: number; body: unknown };

export async function readEvents(stream: ReadableStream<Uint8Array>, onStep: (e: StepEvent) => void): Promise<Done> {
  const reader = stream.getReader();
  const dec = new TextDecoder();
  let buf = "";
  // Returns the done event; step lines go to onStep, blank lines are skipped.
  const handle = (line: string): Done | null => {
    if (!line.trim()) return null;
    const { type, ...rest } = JSON.parse(line);
    if (type === "done") return rest as Done;
    if (type === "step") onStep(rest as StepEvent);
    return null;
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const result = handle(buf.slice(0, nl));
      buf = buf.slice(nl + 1);
      if (result) return result;
    }
  }
  const last = handle(buf); // the final line may arrive without its newline
  if (last) return last;
  throw new Error("The review stream ended before the result arrived.");
}
