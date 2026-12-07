import { createClient } from "@/lib/supabase/server";

/** ¿Quien mira la página pública tiene la sesión iniciada? (para cambiar los botones). */
export async function isSignedIn(): Promise<boolean> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return Boolean(user);
  } catch {
    return false;
  }
}
