// Development only: the auth forms held in one state, for `/dev/kitchen-sink`.
// The real forms own their state and use fixed field ids, so these are built from the same parts with a prefixed id.
import { Lock, LogIn, Mail, UserPlus } from "lucide-react";
import { FormField } from "@/components/auth/FormField";
import { PasswordToggle } from "@/components/auth/PasswordToggle";
import { ServerError } from "@/components/auth/ServerError";
import { SubmitButton } from "@/components/auth/SubmitButton";
import { MIN_PASSWORD_LENGTH, charactersWord } from "@/lib/auth-errors";

// The page renders these without a client directive, so nothing ever calls it.
function ignore() {
  return undefined;
}

interface SignInStateProps {
  idPrefix: string;
  email?: string;
  password?: string;
  errors?: { email?: string; password?: string };
  serverError?: string | null;
  pending?: boolean;
}

export function SignInState({
  idPrefix,
  email = "",
  password = "",
  errors = {},
  serverError,
  pending = false,
}: SignInStateProps) {
  return (
    <div className="space-y-4">
      <FormField
        id={`${idPrefix}-email`}
        type="email"
        label="E-mail"
        value={email}
        onChange={ignore}
        placeholder="jan@example.com"
        autoComplete="off"
        error={errors.email}
        icon={<Mail className="size-4" />}
      />
      <FormField
        id={`${idPrefix}-password`}
        type="password"
        label="Hasło"
        value={password}
        onChange={ignore}
        placeholder="Twoje hasło"
        autoComplete="off"
        error={errors.password}
        icon={<Lock className="size-4" />}
        endContent={<PasswordToggle visible={false} onToggle={ignore} />}
      />
      {serverError ? (
        <div role="alert">
          <ServerError message={serverError} />
        </div>
      ) : null}
      <SubmitButton pending={pending} pendingText="Logowanie…" icon={<LogIn className="size-4" />}>
        Zaloguj się
      </SubmitButton>
    </div>
  );
}

interface SignUpStateProps {
  idPrefix: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
  errors?: { email?: string; password?: string; confirmPassword?: string };
  hint?: string;
  pending?: boolean;
}

export function SignUpState({
  idPrefix,
  email = "",
  password = "",
  confirmPassword = "",
  errors = {},
  hint,
  pending = false,
}: SignUpStateProps) {
  return (
    <div className="space-y-4">
      <FormField
        id={`${idPrefix}-email`}
        type="email"
        label="E-mail"
        value={email}
        onChange={ignore}
        placeholder="jan@example.com"
        autoComplete="off"
        error={errors.email}
        icon={<Mail className="size-4" />}
      />
      <FormField
        id={`${idPrefix}-password`}
        type="password"
        label="Hasło"
        value={password}
        onChange={ignore}
        placeholder={`Co najmniej ${MIN_PASSWORD_LENGTH} ${charactersWord(MIN_PASSWORD_LENGTH)}`}
        autoComplete="off"
        error={errors.password}
        hint={hint ? <p className="text-muted-foreground mt-1 text-xs">{hint}</p> : undefined}
        icon={<Lock className="size-4" />}
        endContent={<PasswordToggle visible={false} onToggle={ignore} />}
      />
      <FormField
        id={`${idPrefix}-confirm-password`}
        type="password"
        label="Powtórz hasło"
        value={confirmPassword}
        onChange={ignore}
        placeholder="Wpisz hasło ponownie"
        autoComplete="off"
        error={errors.confirmPassword}
        icon={<Lock className="size-4" />}
        endContent={<PasswordToggle visible={false} onToggle={ignore} />}
      />
      <SubmitButton pending={pending} pendingText="Zakładanie konta…" icon={<UserPlus className="size-4" />}>
        Załóż konto
      </SubmitButton>
    </div>
  );
}
