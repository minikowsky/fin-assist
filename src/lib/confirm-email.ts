// Why the user is on /auth/confirm-email. The page picks the variant, `ConfirmEmailCard` renders it.
export type ConfirmEmailVariant = "error" | "resent" | "signed-up" | "auto-confirmed" | "neutral";

export const CONFIRM_EMAIL_HEADINGS: Record<ConfirmEmailVariant, string> = {
  error: "Potwierdzenie adresu e-mail",
  resent: "Sprawdź skrzynkę",
  "signed-up": "Sprawdź skrzynkę",
  "auto-confirmed": "Konto utworzone",
  neutral: "Potwierdzenie adresu e-mail",
};
