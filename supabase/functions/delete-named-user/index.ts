import { corsHeaders, response, makeAdminClient, getCaller } from "./base.ts";
import { getManagerRole } from "./common.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "Method not allowed" }, 405);

  try {
    const supabaseAdmin = makeAdminClient();
    if (!supabaseAdmin) {
      console.error("Server configuration error");
      return response({ error: "Server configuration error" }, 500);
    }

    const user = await getCaller(req, supabaseAdmin);
    if (!user) return response({ error: "ログインが必要です。" }, 401);

    const role = await getManagerRole(supabaseAdmin, user.id);
    if (!role) return response({ error: "ユーザーを削除する権限がありません。" }, 403);

    let body;
    try {
      body = await req.json();
    } catch {
      return response({ error: "入力内容を読み取れません。" }, 400);
    }

    const username = body?.username;
    if (typeof username !== "string" || username.length < 1 || username.length > 64) {
      return response({ error: "削除するユーザーIDが正しくありません。" }, 400);
    }

    // 削除できるのは、発行したユーザー（named_users）だけ。管理者アカウントは対象外
    const { data: target, error: targetError } = await supabaseAdmin
      .from("named_users")
      .select("user_id, user_management_enabled")
      .eq("username", username)
      .maybeSingle();

    if (targetError) throw targetError;
    if (!target) return response({ error: "そのユーザーは見つかりません。" }, 404);

    if (target.user_id === user.id) {
      return response({ error: "自分自身は削除できません。" }, 400);
    }

    const { data: targetAdmin } = await supabaseAdmin
      .from("video_admins")
      .select("user_id")
      .eq("user_id", target.user_id)
      .maybeSingle();
    if (targetAdmin) return response({ error: "管理者アカウントは削除できません。" }, 403);

    if (target.user_management_enabled && role !== "admin") {
      return response({ error: "ユーザー管理権限を持つユーザーは、管理者だけが削除できます。" }, 403);
    }

    // アカウントごと削除（named_users は外部キーの設定で一緒に消える）
    const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(target.user_id);
    if (deleteError) {
      console.error("Auth user deletion failed:", deleteError.message);
      return response({ error: "ユーザーを削除できませんでした。" }, 500);
    }

    // 念のため残っていれば消す
    await supabaseAdmin.from("named_users").delete().eq("user_id", target.user_id);

    console.log("Named user deleted:", { userId: target.user_id, username, by: user.id, role });
    return response({ success: true, username });
  } catch (error) {
    console.error("Unexpected error:", error);
    return response({ error: "サーバー内部でエラーが発生しました。" }, 500);
  }
});
