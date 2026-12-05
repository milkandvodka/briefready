import type { Analysis } from "./engine";

export const SAVE_KEY = "briefready:v1";

// localStorage throws when the browser blocks site data: the app then just doesn't save.
export const store = {
  get: () => { try { return localStorage.getItem(SAVE_KEY); } catch { return null; } },
  set: (v: string) => { try { localStorage.setItem(SAVE_KEY, v); } catch { /* not saved */ } },
  clear: () => { try { localStorage.removeItem(SAVE_KEY); } catch { /* nothing saved */ } },
};

export type Saved = {
  v: 1;
  input: string;
  useAi: boolean;
  analysis: Analysis | null; // current brief (v2 after a client reply)
  base: Analysis | null; // v1, kept for the reply diff
  reply: string;
  qEdits: Record<string, string>;
  qHidden: string[];
  qExtra: string[];
  briefOverride: string | null;
};

const isAnalysis = (a: unknown) =>
  a === null || (typeof a === "object" && typeof (a as Analysis).text === "string" && Array.isArray((a as Analysis).items) && Array.isArray((a as Analysis).rejected));

// Drafts live only in this browser. Anything unreadable, partial or from another version is ignored.
export function loadSaved(raw: string | null): Saved | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw);
    const ok =
      s?.v === 1 && typeof s.input === "string" && typeof s.useAi === "boolean" && typeof s.reply === "string" &&
      s.qEdits && typeof s.qEdits === "object" && Array.isArray(s.qHidden) && Array.isArray(s.qExtra) &&
      (s.briefOverride === null || typeof s.briefOverride === "string") && isAnalysis(s.analysis) && isAnalysis(s.base);
    return ok ? (s as Saved) : null;
  } catch {
    return null;
  }
}
