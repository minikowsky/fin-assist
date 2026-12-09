import type { APIRoute } from "astro";
import { z } from "astro/zod";
import { createClient } from "@/lib/supabase";
import { DEFAULT_AFTER_SIGNIN } from "@/lib/redirect";
import type { AuthErrorCode } from "@/lib/auth-errors";

export const prerender = false;

const ConfirmSchema = z.object({
  token_hash: z.string().min(1),
  type: z.literal("email"),
});

// Only the button on /auth/confirm posts here, so a mail scanner that prefetches the email link can't spend the token.
export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();
  const fail = (code: AuthErrorCode) => context.redirect(`/auth/confirm-email?error=${code}`);

  const parsed = ConfirmSchema.safeParse({ token_hash: form.get("token_hash"), type: form.get("type") });
  if (!parsed.success) return fail("link_invalid");

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) return fail("not_configured");

  const { token_hash, type } = parsed.data;
  const { error } = await supabase.auth.verifyOtp({ type, token_hash });

  // Expired, used or made-up tokens all end on the page that can send a new link.
  if (error) return fail("link_invalid");

  return context.redirect(DEFAULT_AFTER_SIGNIN);
};
