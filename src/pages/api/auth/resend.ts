import type { APIRoute } from "astro";
import { z } from "astro/zod";
import { createClient } from "@/lib/supabase";
import { toAuthErrorCode, type AuthErrorCode } from "@/lib/auth-errors";

export const prerender = false;

const ResendSchema = z.object({
  email: z.email(),
});

export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();
  const fail = (code: AuthErrorCode) => context.redirect(`/auth/confirm-email?error=${code}`);

  const parsed = ResendSchema.safeParse({ email: form.get("email") });
  if (!parsed.success) return fail("invalid_input");

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) return fail("not_configured");

  const { email } = parsed.data;
  const { error } = await supabase.auth.resend({ type: "signup", email });

  if (error) return fail(toAuthErrorCode(error));

  // The page's note is conditional ("jeśli konto czeka na potwierdzenie"), so it doesn't say whether the address
  // has an account.
  return context.redirect("/auth/confirm-email?resent=1");
};
