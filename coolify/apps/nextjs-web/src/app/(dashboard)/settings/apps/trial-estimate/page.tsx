import { redirect } from "next/navigation";
import { requireAppRead } from "@/lib/authz-page";

/**
 * 旧 アプリ設定 → 価格試算 の設定画面。価格試算設定（CP11, /config/trial-pricing-engine）
 * へ移動したため、旧ブックマーク互換のためリダイレクトする。
 */
export default async function TrialEstimateSettingsRedirect() {
  const denied = await requireAppRead("app-management");
  if (denied) return denied;
  redirect("/config/trial-pricing-engine");
}
