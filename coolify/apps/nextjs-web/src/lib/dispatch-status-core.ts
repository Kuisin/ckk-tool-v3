/**
 * dispatch-status-core.ts — 書類メールの送付状況（純ロジック・client-safe）。
 * _specs/feature/06-document-dispatch.md §3。
 *
 * 送付（document_mail_deliveries）と社外の出来事（portal_access_logs）から、
 * 書類 1 件がどこまで進んだかを 1 つの段にまとめる。画面のバッジも分析も
 * これを通す — 段の並びを 2 か所で持たない。
 *
 * 段は進んだ順（後ろほど先）:
 *   NOT_SENT → SENT → OPENED（開封の目安。推定）→ LINK_OPENED → VERIFIED
 *   → VIEWED → PDF
 * 別枠: FAILED（1 通も送れていない）/ EXPIRED（送ったが、開かれないまま
 * すべてのリンクが期限切れ・削除）。
 *
 * **判断の根拠にはリンクを開いた以降を使う。** 開封の目安は、メールソフトが
 * 画像を止める・自動で読み込むので、どちらの方向にも外れる。
 */

export const DISPATCH_STAGES = [
  "NOT_SENT",
  "FAILED",
  "SENT",
  "OPENED",
  "LINK_OPENED",
  "VERIFIED",
  "VIEWED",
  "PDF",
  "EXPIRED",
] as const;
export type DispatchStage = (typeof DISPATCH_STAGES)[number];

const PROGRESS: DispatchStage[] = [
  "SENT",
  "OPENED",
  "LINK_OPENED",
  "VERIFIED",
  "VIEWED",
  "PDF",
];

/** 出来事 → それで到達した段。数えない出来事（拒否・自動取得・誤り）は null。 */
export function stageOfAction(action: string): DispatchStage | null {
  switch (action) {
    case "MAIL_OPEN":
      return "OPENED";
    case "LINK_OPEN":
    case "OTP_SENT":
      return "LINK_OPENED";
    case "VERIFIED":
      return "VERIFIED";
    case "VIEW":
      return "VIEWED";
    case "PDF_VIEW":
    case "DOWNLOAD":
      return "PDF";
    default:
      return null;
  }
}

export interface StageInput {
  deliveries: readonly { status: string }[];
  actions: readonly string[];
  /** 送ったリンクがすべて期限切れ・削除済みか（1 本も無ければ false）。 */
  allLinksDead: boolean;
}

export function dispatchStage(input: StageInput): DispatchStage {
  let best = -1;
  for (const a of input.actions) {
    const s = stageOfAction(a);
    if (s) best = Math.max(best, PROGRESS.indexOf(s));
  }
  const sent = input.deliveries.some((d) => d.status === "SENT");
  if (!sent && best < 0) {
    return input.deliveries.length > 0 ? "FAILED" : "NOT_SENT";
  }
  if (best < 0) best = 0;
  // 読まれないまま期限が切れた — 督促や再送の判断に要る印。
  if (input.allLinksDead && best < PROGRESS.indexOf("VIEWED")) {
    return "EXPIRED";
  }
  return PROGRESS[best] as DispatchStage;
}

/** 画面の色（design.md §9 の状態色と同じ考え方）。 */
export const DISPATCH_STAGE_COLOR: Record<DispatchStage, string> = {
  NOT_SENT: "gray",
  FAILED: "red",
  SENT: "blue",
  OPENED: "blue",
  LINK_OPENED: "violet",
  VERIFIED: "violet",
  VIEWED: "green",
  PDF: "green",
  EXPIRED: "orange",
};

/**
 * 送信元 IP を伏せる（v4 は最後の 1 オクテット、v6 は後ろ 4 グループ）。
 * 社内の画面に出すのは「だいたいどこからか」で足りる。
 */
export function maskIp(ip: string | null | undefined): string | null {
  if (!ip) return null;
  const v4 = ip.match(/^(\d+\.\d+\.\d+)\.\d+$/);
  if (v4) return `${v4[1]}.*`;
  if (ip.includes(":")) {
    const groups = ip.split(":");
    return `${groups.slice(0, 4).join(":")}:*`;
  }
  return "*";
}
