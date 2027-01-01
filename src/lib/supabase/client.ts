import { createBrowserClient } from "@supabase/ssr";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";

export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    throw new Error("Brakuje konfiguracji Supabase.");
  }

  return createBrowserClient(url, key);
}

/** Returns the current user id, signing in anonymously on the first visit. */
export async function ensureUser(): Promise<string> {
  const supabase = createClient();
  const { data, error } = await supabase.auth.getSession();
  if (data.session) return data.session.user.id;
  // A network hiccup must not replace the user: an anonymous owner who gets a
  // new id loses control over their own session for good.
  if (isAuthRetryableFetchError(error)) throw error;

  const { data: signedIn, error: signInError } =
    await supabase.auth.signInAnonymously();
  if (signInError || !signedIn.user) {
    throw signInError ?? new Error("Anonymous sign-in failed");
  }
  return signedIn.user.id;
}
