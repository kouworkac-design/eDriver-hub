import { createClient } from "npm:@supabase/supabase-js@2";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "https://kouworkac-design.github.io",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function response(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export function makeAdminClient() {
  const url = Deno.env.get("SUPABASE_URL");
  let secretKey = "";
  const secretKeys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (secretKeys) secretKey = JSON.parse(secretKeys).default || "";
  if (!secretKey) secretKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !secretKey) return null;

  return createClient(url, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

// deno-lint-ignore no-explicit-any
export async function getCaller(req: Request, supabaseAdmin: any) {
  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return null;
  const { data: { user }, error } = await supabaseAdmin.auth.getUser(authorization.substring(7));
  if (error || !user) return null;
  return user;
}
