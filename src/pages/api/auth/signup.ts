import type { APIRoute } from "astro";
import { z } from "astro/zod";
import { createClient } from "@/lib/supabase";
import { MIN_PASSWORD_LENGTH, toAuthErrorCode, type AuthErrorCode } from "@/lib/auth-errors";

export const prerender = false;

const SignUpSchema = z.object({
  email: z.email(),
  password: z.string().min(MIN_PASSWORD_LENGTH),
});

export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();
  const fail = (code: AuthErrorCode) => context.redirect(`/auth/signup?error=${code}`);

  const parsed = SignUpSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return fail("invalid_input");

  // The form checks this too, but it can be sent before hydration or without JavaScript.
  const confirmPassword = form.get("confirmPassword");
  if (confirmPassword !== null && confirmPassword !== parsed.data.password) return fail("invalid_input");

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) return fail("not_configured");

  const { email, password } = parsed.data;
  const { error } = await supabase.auth.signUp({ email, password });

  if (error) return fail(toAuthErrorCode(error));

  return context.redirect("/auth/confirm-email?signed_up=1");
};
