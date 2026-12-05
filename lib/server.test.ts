import { describe, expect, it } from "vitest";
import type { AgentResult } from "./agent";
import type { AiPoint, Analysis } from "./engine";
import { handleAnalyze, ndjson } from "./server";
import { readEvents } from "./stream";
import type { StepEvent } from "./agent";

const result = (points: AiPoint[] = []): AgentResult => ({ points, missingQuestions: {}, notWebsite: false, rejected: [], trace: [], usage: { input: 0, output: 0 } });
const never = async (): Promise<AgentResult> => {
  throw new Error("AI must not be called");
};
let n = 0;
const freshIp = () => `10.0.0.${++n}`; // each test gets its own IP so the rate limiter stays out of the way

describe("handleAnalyze", () => {
  it("rejects empty or malformed input with 400", async () => {
    expect((await handleAnalyze({ text: "   " }, freshIp(), never)).status).toBe(400);
    expect((await handleAnalyze(null, freshIp(), never)).status).toBe(400);
    expect((await handleAnalyze({ text: 42 }, freshIp(), never)).status).toBe(400);
  });

  it("rejects text over 6000 chars with 413", async () => {
    expect((await handleAnalyze({ text: "a".repeat(6001) }, freshIp(), never)).status).toBe(413);
  });

  it("falls back to rules-only with a notice when the AI throws", async () => {
    const r = await handleAnalyze({ text: "Build a modern website quickly." }, freshIp(), never);
    const a = r.body as Analysis;
    expect(r.status).toBe(200);
    expect(a.mode).toBe("rules");
    expect(a.notice).toContain("rules-only");
    expect(a.items.find((i) => i.field === "deliverable")?.status).toBe("confirmed");
  });

  it("sends masked text to the AI", async () => {
    let seen = "";
    const spy = async (t: string) => {
      seen = t;
      return result();
    };
    await handleAnalyze({ text: "Website please, mail a@b.com" }, freshIp(), spy);
    expect(seen).toBe("Website please, mail #######");
  });

  it("drops AI points whose quote is not in the request", async () => {
    const fake = async () =>
      result([{ field: "budget", statement: "Budget ₹50,000", quote: "budget is 50000 rupees", status: "confirmed", reason: "", question: "" }]);
    const a = (await handleAnalyze({ text: "Build a modern website quickly." }, freshIp(), fake)).body as Analysis;
    expect(a.mode).toBe("ai");
    expect(a.rejected).toHaveLength(1);
  });

  it("passes the client's questions to the AI when analysing a reply", async () => {
    let ctx: unknown;
    const spy = async (_t: string, c?: { questions: string[] }) => {
      ctx = c;
      return result();
    };
    await handleAnalyze({ text: "Yes, 5 pages.", questions: ["Which pages do you need?"] }, freshIp(), spy);
    expect(ctx).toEqual({ questions: ["Which pages do you need?"] });
  });

  it("returns 429 after 20 requests a minute from one IP, then recovers", async () => {
    const ip = freshIp();
    const quiet = async () => result();
    const t0 = 1_000_000;
    for (let i = 0; i < 20; i++) expect((await handleAnalyze({ text: "website" }, ip, quiet, t0)).status).toBe(200);
    expect((await handleAnalyze({ text: "website" }, ip, quiet, t0 + 1000)).status).toBe(429);
    expect((await handleAnalyze({ text: "website" }, ip, quiet, t0 + 61_000)).status).toBe(200);
  });
});

describe("live progress", () => {
  it("passes the reviewer's step events through to onStep", async () => {
    const seen: string[] = [];
    const reviewer = async (_t: string, _c?: { questions: string[] }, onStep?: (e: StepEvent) => void) => {
      onStep?.({ step: "read", running: true });
      onStep?.({ step: "read", running: false, detail: "13 checklist fields read", ms: 900 });
      return result();
    };
    await handleAnalyze({ text: "Website please" }, freshIp(), reviewer, Date.now(), undefined, (e) => seen.push(`${e.step}:${e.running}`));
    expect(seen).toEqual(["read:true", "read:false"]);
  });

  it("streams step lines, then one done line with the status and body", async () => {
    const stream = ndjson(async (onStep) => {
      onStep({ step: "read", running: true });
      return { status: 200, body: { error: "x" } };
    });
    const lines = (await new Response(stream).text()).trim().split("\n").map((l) => JSON.parse(l));
    expect(lines).toEqual([{ type: "step", step: "read", running: true }, { type: "done", status: 200, body: { error: "x" } }]);
  });

  it("still ends the stream with a done line (status 500) if the review crashes", async () => {
    const stream = ndjson(async () => {
      throw new Error("boom");
    });
    const lines = (await new Response(stream).text()).trim().split("\n").map((l) => JSON.parse(l));
    expect(lines.at(-1)).toMatchObject({ type: "done", status: 500 });
  });
});

describe("readEvents (browser side of the stream)", () => {
  const chunks = (...parts: string[]) =>
    new ReadableStream<Uint8Array>({
      start(c) {
        for (const p of parts) c.enqueue(new TextEncoder().encode(p));
        c.close();
      },
    });

  it("reassembles lines split across network chunks and returns the done event", async () => {
    const steps: string[] = [];
    const done = await readEvents(chunks('{"type":"step","step":"re', 'ad","running":true}\n{"type":"done","status":200,', '"body":{"ok":1}}\n'), (e) => steps.push(e.step));
    expect(steps).toEqual(["read"]);
    expect(done).toEqual({ status: 200, body: { ok: 1 } });
  });

  it("throws if the stream ends without a done line, so the browser can fall back", async () => {
    await expect(readEvents(chunks('{"type":"step","step":"read","running":true}\n'), () => {})).rejects.toThrow();
  });
});

describe("stream edge cases", () => {
  it("readEvents accepts a final line without a trailing newline", async () => {
    const s = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new TextEncoder().encode('{"type":"done","status":200,"body":{"ok":1}}'));
        c.close();
      },
    });
    expect(await readEvents(s, () => {})).toEqual({ status: 200, body: { ok: 1 } });
  });

  it("keeps the review going quietly if the browser disconnects mid-stream", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let threw = false;
    let finished = false;
    const stream = ndjson(async (onStep) => {
      onStep({ step: "read", running: true });
      await gate;
      try {
        onStep({ step: "read", running: false, detail: "x", ms: 1 });
      } catch {
        threw = true;
      }
      finished = true;
      return { status: 200, body: { error: "x" } };
    });
    const reader = stream.getReader();
    await reader.read();
    await reader.cancel();
    release();
    await new Promise((r) => setTimeout(r, 10));
    expect(finished).toBe(true);
    expect(threw).toBe(false);
  });
});
