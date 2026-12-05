import type { Analysis } from "./engine";

export const SAVE_KEY = "briefready:v1";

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

// Drafts live only in this browser. Anything unreadable or from another version is ignored.
export function loadSaved(raw: string | null): Saved | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw);
    return s?.v === 1 && typeof s.input === "string" ? (s as Saved) : null;
  } catch {
    return null;
  }
}
