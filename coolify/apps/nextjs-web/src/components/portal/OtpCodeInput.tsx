"use client";

/**
 * 確認コードの入力欄（取引先ポータル）。
 *
 * **ブラウザの自動入力に合わせてある**:
 *   - `autocomplete="one-time-code"` … iOS / macOS の Safari は、メールや SMS に届いた
 *     コードをキーボードの上に出して 1 タップで入れられる（「メールから」）。Android の
 *     Chrome も同じ属性を見る
 *   - `inputmode="numeric"` … 数字のキーボードを出す（コードは数字だけ —
 *     portal-auth-core.ts generateNumericCode）
 *   - 入った値は数字だけに整える（貼り付け・自動入力で付く空白やハイフンを落とす）
 *   - **桁が揃ったらそのまま送る**（onComplete）。自動入力の後にもう 1 回押させない。
 *     失敗したあとに同じ値で何度も送り直さないよう、値が変わったときにだけ呼ぶ
 */
import { TextInput } from "@mantine/core";
import { useTranslations } from "next-intl";
import { useRef } from "react";
import { digitsOnly, PORTAL_OTP_LENGTH } from "@/lib/portal-auth-core";

export function OtpCodeInput({
  value,
  onChange,
  onComplete,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  /** 桁が揃ったとき（値が変わった直後に 1 回だけ）。 */
  onComplete?: (code: string) => void;
  disabled?: boolean;
}) {
  const tr = useTranslations();
  const lastSubmitted = useRef<string | null>(null);

  return (
    <TextInput
      autoComplete="one-time-code"
      autoFocus
      disabled={disabled}
      inputMode="numeric"
      label={tr("common.verificationCode")}
      maxLength={PORTAL_OTP_LENGTH + 4}
      name="one-time-code"
      onChange={(e) => {
        const next = digitsOnly(e.currentTarget.value).slice(
          0,
          PORTAL_OTP_LENGTH,
        );
        onChange(next);
        if (
          onComplete &&
          next.length === PORTAL_OTP_LENGTH &&
          next !== lastSubmitted.current
        ) {
          lastSubmitted.current = next;
          onComplete(next);
        }
      }}
      pattern="[0-9]*"
      placeholder={"0".repeat(PORTAL_OTP_LENGTH)}
      styles={{
        input: { fontVariantNumeric: "tabular-nums", letterSpacing: "0.15em" },
      }}
      value={value}
    />
  );
}
