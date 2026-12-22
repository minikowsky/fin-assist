export interface DerivedTitle {
  // Unmasked; the mapper masks it.
  text: string;
  // The rule that matched, so tests can count the sources.
  source: "location" | "counterparty" | "type";
}

const collapse = (text: string) => text.trim().replace(/\s+/g, " ");

// `Lokalizacja: Adres: PIEK CUK. BINDRICH SP. Miasto: Kielce Kraj: POLSKA` → the merchant. Searching from just
// after `Adres:` keeps its space, so an empty address (`Adres: Miasto: …`) ends at once.
function fromLocation(fragments: string[]): string {
  const fragment = fragments.find((text) => text.startsWith("Lokalizacja:") && text.includes("Adres:"));
  if (fragment === undefined) return "";
  const address = fragment.slice(fragment.indexOf("Adres:") + "Adres:".length);
  const ends = [address.indexOf(" Miasto:"), address.indexOf(" Kraj:")].filter((index) => index >= 0);
  return collapse(ends.length > 0 ? address.slice(0, Math.min(...ends)) : address);
}

// `Nazwa odbiorcy: URZĄD SKARBOWY` or `Nazwa nadawcy: Jan` → the counterparty of a transfer.
function fromCounterparty(fragments: string[]): string {
  const fragment = fragments.find((text) => text.startsWith("Nazwa odbiorcy:") || text.startsWith("Nazwa nadawcy:"));
  if (fragment === undefined) return "";
  return collapse(fragment.slice(fragment.indexOf(":") + 1));
}

// The CSV has no title column, so the title is the merchant or counterparty, falling back to the transaction type.
// First match wins; a rule that yields an empty string is skipped.
export function deriveTitle(type: string, fragments: string[]): DerivedTitle {
  const location = fromLocation(fragments);
  if (location !== "") return { text: location, source: "location" };
  const counterparty = fromCounterparty(fragments);
  if (counterparty !== "") return { text: counterparty, source: "counterparty" };
  return { text: collapse(type), source: "type" };
}
