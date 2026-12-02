import { redirect } from "next/navigation";

/**
 * 旧 ファイル（ZF11）。/settings/files へ移動したため、旧ブックマーク互換の
 * ためリダイレクトする。
 */
export default function AdminFilesRedirect() {
  redirect("/settings/files");
}
