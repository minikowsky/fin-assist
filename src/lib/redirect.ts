export const DEFAULT_AFTER_SIGNIN = "/dashboard";
// Longer values are no page of this app; they would only bloat the Location header.
export const MAX_NEXT_LENGTH = 2048;

// Never fetched; only gives relative paths something to resolve against.
const PLACEHOLDER_ORIGIN = "https://placeholder.invalid";

// Parses the value the way a browser would (tabs and newlines dropped, `\` read as `/`, dot-segments collapsed)
// and returns its path + query, or null when it would leave the site.
function sameSitePath(value: string): string | null {
  if (!value.startsWith("/")) return null;
  let url: URL;
  try {
    url = new URL(value, PLACEHOLDER_ORIGIN);
  } catch {
    return null;
  }
  return url.origin === PLACEHOLDER_ORIGIN ? url.pathname + url.search : null;
}

// Turns an untrusted `next` value into a same-site destination; anything else falls back to the dashboard.
export function safeNextPath(value: unknown): string {
  if (typeof value !== "string" || value.length > MAX_NEXT_LENGTH) return DEFAULT_AFTER_SIGNIN;
  const path = sameSitePath(value);
  // The emitted path is parsed again: `/.//evil.example` collapses to `//evil.example`, which browsers follow off-site.
  if (path === null || path.startsWith("//") || sameSitePath(path) === null) return DEFAULT_AFTER_SIGNIN;
  return path;
}
