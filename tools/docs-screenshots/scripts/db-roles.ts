/**
 * db-roles.ts — 検査で立てるアプリを「本番と同じ DB ロール」で繋ぐための小道具。
 *
 * 使い捨て DB はシードも検査の下ごしらえも postgres（スーパーユーザー）で行うが、
 * **アプリまで postgres で動かすと権限の欠けが検査で見えない** — 本番の Web は
 * `app`、共有端末は `kiosk`、社外向けポータルは `portal` で繋ぐので、`shared-db/sql/grants.sql` に書き忘れた
 * 権限は本番でだけ `permission denied` になる。アプリの起動だけロールを替える。
 *
 * grants.sql はロールが無ければ NOLOGIN の受け皿を作るだけなので、ここで
 * ログインできるようにする（パスワードは使い捨て DB の postgres と同じ）。
 * 検索パスは本番では `IN DATABASE ckk` で付くが、シナリオは DB を複製して別名で
 * 使うので、ロール全体に付け直す。
 */
export type AppDbRole = "app" | "kiosk" | "portal";

const ROLE_PASSWORD = "shots";

/** シードの最後に流す SQL（grants.sql の後）。 */
export const ROLE_LOGIN_SQL = `
ALTER ROLE app   LOGIN PASSWORD '${ROLE_PASSWORD}';
ALTER ROLE kiosk LOGIN PASSWORD '${ROLE_PASSWORD}';
ALTER ROLE kiosk SET search_path = app;
ALTER ROLE portal LOGIN PASSWORD '${ROLE_PASSWORD}';
ALTER ROLE portal SET search_path = app;
`;

/** postgres 用の接続文字列を、同じ DB へ `role` で繋ぐものに替える。 */
export function roleDatabaseUrl(databaseUrl: string, role: AppDbRole): string {
  const url = new URL(databaseUrl);
  url.username = role;
  url.password = ROLE_PASSWORD;
  return url.toString();
}
