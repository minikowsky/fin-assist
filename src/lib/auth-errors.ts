// Same as Supabase's `minimum_password_length` (supabase/config.toml locally, the dashboard in production).
export const MIN_PASSWORD_LENGTH = 6;

// Polish plural of "znak": 1 znak, 2–4 znaki (but 12–14 znaków), otherwise znaków.
export function charactersWord(count: number) {
  if (count === 1) return "znak";
  const lastDigit = count % 10;
  const lastTwoDigits = count % 100;
  return lastDigit >= 2 && lastDigit <= 4 && (lastTwoDigits < 12 || lastTwoDigits > 14) ? "znaki" : "znaków";
}

// Auth redirects carry only these app-level codes; pages show the fixed Polish message for a code,
// never text taken from the URL or from Supabase.
const AUTH_ERROR_MESSAGES = {
  invalid_credentials: "Nieprawidłowy e-mail lub hasło.",
  email_not_confirmed: "Adres e-mail nie został jeszcze potwierdzony. Wyślij link ponownie poniżej.",
  user_already_exists: "Konto z tym adresem już istnieje. Zaloguj się.",
  weak_password: `Hasło jest za słabe — użyj co najmniej ${MIN_PASSWORD_LENGTH} ${charactersWord(MIN_PASSWORD_LENGTH)}.`,
  invalid_input: "Sprawdź wpisane dane.",
  rate_limited: "Za dużo prób. Odczekaj chwilę i spróbuj ponownie.",
  signup_disabled: "Rejestracja jest chwilowo wyłączona.",
  link_invalid: "Link potwierdzający wygasł lub jest nieprawidłowy. Wyślij nowy poniżej.",
  not_configured: "Logowanie jest niedostępne — brak konfiguracji Supabase.",
  unknown: "Coś poszło nie tak. Spróbuj ponownie.",
} as const;

export type AuthErrorCode = keyof typeof AUTH_ERROR_MESSAGES;

// Supabase `AuthError.code` values (@supabase/auth-js ErrorCode) that have their own app code.
const FROM_SUPABASE_CODE = new Map<string, AuthErrorCode>([
  ["invalid_credentials", "invalid_credentials"],
  ["email_not_confirmed", "email_not_confirmed"],
  ["user_already_exists", "user_already_exists"],
  ["email_exists", "user_already_exists"],
  ["weak_password", "weak_password"],
  ["validation_failed", "invalid_input"],
  ["email_address_invalid", "invalid_input"],
  ["over_request_rate_limit", "rate_limited"],
  ["over_email_send_rate_limit", "rate_limited"],
  ["signup_disabled", "signup_disabled"],
  ["otp_expired", "link_invalid"],
]);

export function toAuthErrorCode(error: unknown): AuthErrorCode {
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
  if (typeof code !== "string") return "unknown";
  return FROM_SUPABASE_CODE.get(code) ?? "unknown";
}

function isAuthErrorCode(code: string): code is AuthErrorCode {
  // Own keys only, so `?error=constructor` and the like fall through to `unknown`.
  return Object.hasOwn(AUTH_ERROR_MESSAGES, code);
}

export function authErrorMessage(code: string | null): string | null {
  if (code === null) return null;
  return AUTH_ERROR_MESSAGES[isAuthErrorCode(code) ? code : "unknown"];
}
