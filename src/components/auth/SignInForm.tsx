import { useState } from "react";
import { Mail, Lock, LogIn } from "lucide-react";
import { FormField } from "@/components/auth/FormField";
import { PasswordToggle } from "@/components/auth/PasswordToggle";
import { SubmitButton } from "@/components/auth/SubmitButton";
import { ServerError } from "@/components/auth/ServerError";
import { useAuthForm } from "@/components/hooks/useAuthForm";

interface Props {
  serverError?: string | null;
  // Page to return to after sign-in; the endpoint validates it.
  next?: string | null;
  // Only for pages that render the form more than once. Field names stay unprefixed.
  idPrefix?: string;
}

export default function SignInForm({ serverError, next, idPrefix = "" }: Props) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});

  function validate() {
    const nextErrors: typeof errors = {};
    if (!email.trim()) {
      nextErrors.email = "Podaj adres e-mail";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      nextErrors.email = "Wpisz poprawny adres e-mail";
    }
    if (!password) {
      nextErrors.password = "Podaj hasło";
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  function clearError(field: keyof typeof errors) {
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  }

  const { pending, serverErrorRef, handleSubmit } = useAuthForm(validate);

  return (
    <form method="POST" action="/api/auth/signin" className="space-y-4" onSubmit={handleSubmit} noValidate>
      {next ? <input type="hidden" name="next" value={next} /> : null}

      <FormField
        id={`${idPrefix}email`}
        name="email"
        type="email"
        label="E-mail"
        value={email}
        onChange={(v) => {
          setEmail(v);
          clearError("email");
        }}
        placeholder="jan@example.com"
        autoComplete="username"
        error={errors.email}
        icon={<Mail className="size-4" />}
      />

      <FormField
        id={`${idPrefix}password`}
        name="password"
        label="Hasło"
        type={showPassword ? "text" : "password"}
        value={password}
        onChange={(v) => {
          setPassword(v);
          clearError("password");
        }}
        placeholder="Twoje hasło"
        autoComplete="current-password"
        error={errors.password}
        icon={<Lock className="size-4" />}
        endContent={
          <PasswordToggle
            visible={showPassword}
            onToggle={() => {
              setShowPassword(!showPassword);
            }}
          />
        }
      />

      {serverError ? (
        <div ref={serverErrorRef} role="alert" tabIndex={-1} className="outline-none">
          <ServerError message={serverError} />
        </div>
      ) : null}

      <SubmitButton pending={pending} pendingText="Logowanie…" icon={<LogIn className="size-4" />}>
        Zaloguj się
      </SubmitButton>
    </form>
  );
}
