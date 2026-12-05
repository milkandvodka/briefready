// Clipboard API first; falls back to a hidden textarea for browsers or contexts that block it.
// The timeout covers browsers where writeText never settles (permission prompt, no user gesture).
export async function copyText(text: string): Promise<boolean> {
  try {
    const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("clipboard timeout")), 1500));
    await Promise.race([navigator.clipboard.writeText(text), timeout]);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      ta.remove();
    }
  }
}
