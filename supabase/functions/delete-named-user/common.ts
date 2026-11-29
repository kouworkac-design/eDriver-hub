// 呼び出した人が「ユーザー管理」をしてよいかを確認する（管理者 or 有効なユーザー管理者）
// deno-lint-ignore no-explicit-any
export async function getManagerRole(supabaseAdmin: any, userId: string) {
  const { data: adminRecord, error: adminError } = await supabaseAdmin
    .from("video_admins")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();

  if (adminError) throw adminError;
  if (adminRecord) return "admin";

  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(new Date());
  const { data: me, error: meError } = await supabaseAdmin
    .from("named_users")
    .select("is_active, user_management_enabled, expires_on")
    .eq("user_id", userId)
    .maybeSingle();

  if (meError) throw meError;
  if (
    me && me.is_active && me.user_management_enabled &&
    (!me.expires_on || me.expires_on >= today)
  ) {
    return "user_manager";
  }

  return null;
}
