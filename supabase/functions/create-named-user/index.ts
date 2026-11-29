import { corsHeaders, response, makeAdminClient, getCaller } from "./base.ts";
import { getManagerRole } from "./common.ts";

// ログインIDを大文字・小文字を区別した内部メールアドレスに変換
async function makeInternalEmail(username: string) {
  const bytes = new TextEncoder().encode(username);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hash = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `u-${hash.slice(0, 48)}@named-login.invalid`;
}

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

    // 管理者、またはユーザー管理権限を持つ人だけが作成できる
    const role = await getManagerRole(supabaseAdmin, user.id);
    if (!role) return response({ error: "ユーザーを発行する権限がありません。" }, 403);

    let body;
    try {
      body = await req.json();
    } catch {
      return response({ error: "入力内容を読み取れません。" }, 400);
    }

    const username = body?.username;
    const password = body?.password;

    if (
      typeof username !== "string" || username.length < 1 || username.length > 64 ||
      /[\u0000-\u001F\u007F]/.test(username)
    ) {
      return response({ error: "ログインIDは1〜64文字で入力してください。" }, 400);
    }

    if (typeof password !== "string" || password.length < 8 || password.length > 72) {
      return response({ error: "パスワードは8〜72文字で入力してください。" }, 400);
    }

    const internalEmail = await makeInternalEmail(username);

    const { data: authData, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email: internalEmail,
      password,
      email_confirm: true,
      user_metadata: { username },
    });

    if (createError || !authData.user) {
      console.error("Auth user creation failed:", createError?.message);
      return response({
        error: "ユーザーを作成できませんでした。ログインIDが既に使用されている可能性があります。",
      }, 400);
    }

    const newUserId = authData.user.id;

    const { error: insertError } = await supabaseAdmin
      .from("named_users")
      .insert({ user_id: newUserId, username, is_active: true });

    if (insertError) {
      console.error("Named user registration failed:", { code: insertError.code, message: insertError.message });
      await supabaseAdmin.auth.admin.deleteUser(newUserId);
      return response({
        error: "ユーザー情報の登録に失敗しました。ログインIDが既に使用されている可能性があります。",
      }, 400);
    }

    console.log("Named user created:", { userId: newUserId, username, by: user.id, role });
    return response({ success: true, message: "ネームドユーザーを作成しました。", username });
  } catch (error) {
    console.error("Unexpected error:", error);
    return response({ error: "サーバー内部でエラーが発生しました。" }, 500);
  }
});
