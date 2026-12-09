import type { APIRoute } from "astro";
import { z } from "astro/zod";
import { createClient } from "@/lib/supabase";
import { MAX_NEXT_LENGTH, safeNextPath } from "@/lib/redirect";
import { toAuthErrorCode, type AuthErrorCode } from "@/lib/auth-errors";

export const prerender = false;

const SignInSchema = z.object({
  email: z.email(),
  password: z.string().min(1),
  next: z.string().optional(),
});

export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();
  const next = form.get("next");
  // Keep the requested page across a failed attempt; it is validated again when sign-in succeeds.
  const nextQuery =
    typeof next === "string" && next && next.length <= MAX_NEXT_LENGTH ? `&next=${encodeURIComponent(next)}` : "";
  const fail = (code: AuthErrorCode) => context.redirect(`/auth/signin?error=${code}${nextQuery}`);

  // A form without a `next` field reads as null, which the schema treats as not given.
  const parsed = SignInSchema.safeParse({
    email: form.get("email"),
    password: form.get("password"),
    next: next ?? undefined,
  });
  if (!parsed.success) return fail("invalid_input");

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) return fail("not_configured");

  const { email, password } = parsed.data;
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    const code = toAuthErrorCode(error);
    // The confirmation page is where the link can be sent again.
    if (code === "email_not_confirmed") return context.redirect("/auth/confirm-email?error=email_not_confirmed");
    return fail(code);
  }

  return context.redirect(safeNextPath(parsed.data.next));
};
