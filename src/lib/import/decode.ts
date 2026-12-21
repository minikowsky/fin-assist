export type DecodeResult =
  { ok: true; text: string; encoding: "utf-8" | "windows-1250" } | { ok: false; error: "damaged_encoding" };

// The bank exports Windows-1250, but a file re-saved in an editor is UTF-8, and the ASCII header can't tell them apart.
// A Windows-1250 file with Polish letters is never valid UTF-8, so a strict UTF-8 decode decides.
// Never the "iso-8859-2" label: it decodes ą as š.
export function decodeBankFile(bytes: Uint8Array): DecodeResult {
  let text: string;
  try {
    // `fatal` throws on invalid UTF-8 instead of inserting U+FFFD. A UTF-8 BOM is stripped by default.
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { ok: true, text: new TextDecoder("windows-1250").decode(bytes), encoding: "windows-1250" };
  }
  // Valid UTF-8 that holds U+FFFD: an editor opened the Windows-1250 file as UTF-8 and saved the replacement
  // characters, so the Polish letters are gone and no decoder can bring them back.
  if (text.includes("\uFFFD")) return { ok: false, error: "damaged_encoding" };
  return { ok: true, text, encoding: "utf-8" };
}
