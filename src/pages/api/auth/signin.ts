import type { APIRoute } from "astro";
import { createClient } from "@/lib/supabase";
import { MAX_NEXT_LENGTH, safeNextPath } from "@/lib/redirect";

export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();
  const email = form.get("email") as string;
  const password = form.get("password") as string;
  const next = form.get("next");
  // Keep the requested page across a failed attempt; it is validated again when sign-in succeeds.
  const nextQuery =
    typeof next === "string" && next && next.length <= MAX_NEXT_LENGTH ? `&next=${encodeURIComponent(next)}` : "";

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) {
    return context.redirect(`/auth/signin?error=${encodeURIComponent("Supabase is not configured")}${nextQuery}`);
  }
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return context.redirect(`/auth/signin?error=${encodeURIComponent(error.message)}${nextQuery}`);
  }

  return context.redirect(safeNextPath(next));
};
