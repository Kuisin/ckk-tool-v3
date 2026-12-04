import { notFound, redirect } from "next/navigation";
import { requireAppRead } from "@/lib/authz-page";
import { docDisplayId } from "@/lib/doc-ref";
import {
  isPortalDocumentType,
  PORTAL_DOCUMENT_DETAIL,
} from "@/lib/portal-documents-core";
import { linkChangeDocument } from "@/lib/portal-link-changes";

export const dynamic = "force-dynamic";

/**
 * 社外アクセスの変更申請（承認対象）→ リンクが指す書類の「送付」タブへ送るだけの
 * ページ。承認依頼は申請の uuid を指すが、人が見たいのは書類の送付状況（保留中の
 * 申請はそこに承認・差し戻しのボタンつきで出る）。未処理一覧 (GT11) の行から
 * 1 クリックで着けるよう、ここで読み替えて 302 する（加工プログラムの変更と同じ）。
 */
export default async function PortalLinkChangeRedirectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const doc = await linkChangeDocument(id);
  if (!doc || !isPortalDocumentType(doc.resourceType)) notFound();
  const detail = PORTAL_DOCUMENT_DETAIL[doc.resourceType];
  // 書類のアプリを読めない人には、書類の存在も見せない。
  const denied = await requireAppRead(detail.appKey);
  if (denied) return denied;
  redirect(
    `${detail.path}/${encodeURIComponent(docDisplayId(doc.resourceType, doc.docRef))}?tab=dispatch`,
  );
}
