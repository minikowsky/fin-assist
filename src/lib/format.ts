const plnFormat = new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN" });

export function formatPln(grosze: number): string {
  return plnFormat.format(grosze / 100);
}

// `YYYY-MM-DD` to `dd.mm.yyyy` from the string parts. `new Date(iso)` is UTC midnight, which can show the previous day.
export function formatDate(iso: string): string {
  return iso.split("-").reverse().join(".");
}

// Amount as the edit dialog's text field takes it, e.g. `-12,34`; `parseAmountInput` reads it back exactly.
export function groszeToInput(grosze: number): string {
  const digits = String(Math.abs(grosze)).padStart(3, "0");
  return `${grosze < 0 ? "-" : ""}${digits.slice(0, -2)},${digits.slice(-2)}`;
}
