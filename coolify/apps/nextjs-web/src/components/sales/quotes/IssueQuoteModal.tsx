"use client";

/**
 * IssueQuoteModal — 見積書 発行（DRAFT → ISSUED）.
 *
 * **順序が重要** — まず `onIssue`（issueQuote Server Action）で状態を ISSUED に
 * してから PDF を生成する。PDF ルートは未発行（DRAFT）の見積書を 403 で拒否する
 * ため、逆順だと必ず生成に失敗する。生成された PDF（Gotenberg → SeaweedFS）は
 * 詳細ページの「PDF」タブで閲覧できる。
 *
 * 送付（メール・郵送・FAX・ポータル）は **PDF の保存が済んでから**行う。
 * 取引先ごとの送付方法とメールのモードは DispatchSection がサーバーから読み、
 * 「発行時に必須」のメールが送れないときは発行ボタンを押せない（サーバーも
 * 同じ判定で拒む — lib/document-dispatch-core.ts）。メールに PDF は付けず、
 * 宛先に束縛した書類リンク（開くと確認コード）を載せる。
 */

import { Stack, Text } from "@mantine/core";
import { DatePickerInput } from "@mantine/dates";
import { notifications } from "@mantine/notifications";
import { IconCalendar } from "@tabler/icons-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  type DispatchChoice,
  DispatchSection,
  NO_DISPATCH,
  runDispatchAfterIssue,
} from "@/components/ui/DocumentDispatch";
import { type ModalBaseProps, ModalShell } from "@/components/ui/modals";
import type { PdfFileMeta } from "@/components/ui/PdfAttachmentPanel";
import { docNo } from "@/lib/doc-number";

export function IssueQuoteModal({
  opened,
  onClose,
  quoteId,
  quoteNumber,
  defaultValidUntil,
  onIssue,
  onIssued,
}: ModalBaseProps & {
  quoteId: string;
  quoteNumber: string;
  defaultValidUntil: string | null;
  /** 発行（Server Action）。成功 = true のときだけ PDF を生成する。 */
  onIssue: (validUntil: string | null) => Promise<boolean>;
  /** 発行 + PDF 生成後に呼ぶ（meta は生成できなかった場合 null）。 */
  onIssued: (pdf: PdfFileMeta | null) => void;
}) {
  const tr = useTranslations();
  const [validUntil, setValidUntil] = useState<string | null>(
    defaultValidUntil,
  );
  const [loading, setLoading] = useState(false);
  const [dispatch, setDispatch] = useState<DispatchChoice>(NO_DISPATCH);

  const issue = async () => {
    setLoading(true);
    // 1) 発行（失敗時は呼び出し側がエラー通知を出す — モーダルは開いたまま）。
    const issued = await onIssue(validUntil);
    if (!issued) {
      setLoading(false);
      return;
    }
    // 2) PDF 生成: route が Gotenberg でレンダリングし SeaweedFS に保存する。
    let meta: PdfFileMeta | null = null;
    try {
      const res = await fetch(
        `/api/pdf/quote?id=${encodeURIComponent(quoteId)}`,
      );
      if (!res.ok) throw new Error(`PDF route ${res.status}`);
      const blob = await res.blob();
      meta = { sizeBytes: blob.size, generatedAt: new Date().toISOString() };
      notifications.show({
        title: tr("common.issued"),
        message: tr("sales.issueQuoteModal.issuedAndSaved", {
          number: docNo(quoteNumber),
        }),
        color: "green",
      });
      // 3) 送付（PDF が保存できたときだけ）。失敗しても発行は済んでいるので、
      //    詳細画面の「送付」タブから送り直せる。
      await runDispatchAfterIssue("quotes", quoteNumber, dispatch, tr);
    } catch {
      notifications.show({
        title: tr("sales.quotes.issuedPdfGenerationFailed"),
        message: tr("sales.quotes.pDFGenerationFailedYouCanRetry"),
        color: "orange",
      });
    } finally {
      setLoading(false);
    }
    onIssued(meta);
    onClose();
  };

  return (
    <ModalShell
      confirmColor="blue"
      confirmDisabled={dispatch.blockIssue}
      confirmLabel={tr("common.issue")}
      loading={loading}
      onClose={onClose}
      onConfirm={issue}
      opened={opened}
      size="sm"
      title={tr("sales.quotes.issueTheQuote")}
    >
      <Stack gap="sm">
        <Text size="sm">
          {tr("sales.issueQuoteModal.confirmIssueMessage", {
            number: docNo(quoteNumber),
          })}
        </Text>
        <DatePickerInput
          clearable
          label={tr("common.validUntil2")}
          leftSection={<IconCalendar size={14} />}
          onChange={setValidUntil}
          placeholder={tr("common.pickADate")}
          value={validUntil}
          valueFormat="YYYY/MM/DD"
        />
        <DispatchSection
          number={quoteNumber}
          onChange={setDispatch}
          opened={opened}
          type="quotes"
        />
      </Stack>
    </ModalShell>
  );
}
