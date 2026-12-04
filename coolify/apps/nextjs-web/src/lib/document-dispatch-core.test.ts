import { describe, expect, it } from "vitest";
import {
  canMarkSentManually,
  type DispatchEnv,
  type DispatchSetting,
  isFullyDispatched,
  issueMailPolicy,
  legacyDispatchSetting,
  normalizeEmailList,
  outstandingMethods,
  resolveRecipients,
  validateDispatchSetting,
} from "./document-dispatch-core";

const on: DispatchEnv = { portalEnabled: true, mailerConfigured: true };
const off: DispatchEnv = { portalEnabled: false, mailerConfigured: true };

const s = (over: Partial<DispatchSetting> = {}): DispatchSetting => ({
  methods: ["EMAIL"],
  emailMode: "OPTIONAL",
  emailTo: [],
  emailCc: [],
  mailOpenTracking: true,
  legacy: false,
  ...over,
});

describe("issueMailPolicy", () => {
  it("EMAIL を選んでいなければ出さない", () => {
    const p = issueMailPolicy(
      s({ methods: ["POST"], emailMode: null }),
      on,
      true,
    );
    expect(p.show).toBe(false);
    expect(p.blockIssue).toBe(false);
  });

  it("任意は既定オフ（従来の見積書だけ既定オン）", () => {
    expect(issueMailPolicy(s(), on, true)).toMatchObject({
      checked: false,
      locked: false,
    });
    expect(
      issueMailPolicy(legacyDispatchSetting("quotes"), on, true).checked,
    ).toBe(true);
  });

  it("送付必須は既定オン・外せる", () => {
    expect(
      issueMailPolicy(s({ emailMode: "REQUIRED" }), on, true),
    ).toMatchObject({ checked: true, locked: false, blockIssue: false });
  });

  it("発行時に必須はオン固定", () => {
    expect(
      issueMailPolicy(s({ emailMode: "REQUIRED_ON_ISSUE" }), on, true),
    ).toMatchObject({ checked: true, locked: true, blockIssue: false });
  });

  it("発行時に必須で宛先が無ければ発行を止める", () => {
    expect(
      issueMailPolicy(s({ emailMode: "REQUIRED_ON_ISSUE" }), on, false),
    ).toMatchObject({ blocked: "noRecipient", blockIssue: true });
  });

  it("送付必須で宛先が無くても発行は止めない", () => {
    expect(
      issueMailPolicy(s({ emailMode: "REQUIRED" }), on, false).blockIssue,
    ).toBe(false);
  });

  it("ポータルが無効な環境では設定を無視する（発行を止めない）", () => {
    expect(
      issueMailPolicy(s({ emailMode: "REQUIRED_ON_ISSUE" }), off, true),
    ).toMatchObject({ blocked: "portalDisabled", blockIssue: false });
  });

  it("発行の無い書類（注文請書）では発行時に必須 = 送付必須", () => {
    expect(
      issueMailPolicy(s({ emailMode: "REQUIRED_ON_ISSUE" }), on, false, false)
        .blockIssue,
    ).toBe(false);
  });
});

describe("送付済みの判定", () => {
  const all = s({
    methods: ["EMAIL", "POST", "PORTAL"],
    emailMode: "REQUIRED",
  });

  it("必要な方法がすべて済めば送付済み", () => {
    expect(
      isFullyDispatched(all, on, new Set(["EMAIL", "POST", "PORTAL"])),
    ).toBe(true);
    expect(outstandingMethods(all, on, new Set(["EMAIL"]))).toEqual([
      "POST",
      "PORTAL",
    ]);
  });

  it("任意のメールは数えない", () => {
    const opt = s({ methods: ["EMAIL", "POST"], emailMode: "OPTIONAL" });
    expect(isFullyDispatched(opt, on, new Set(["POST"]))).toBe(true);
  });

  it("ポータルが無効ならメールとポータルは数えない", () => {
    expect(isFullyDispatched(all, off, new Set(["POST"]))).toBe(true);
  });

  it("必要な方法が無ければ自動では送付済みにならない（手で決める）", () => {
    expect(isFullyDispatched(s(), on, new Set())).toBe(false);
    expect(
      isFullyDispatched(legacyDispatchSetting("invoices"), on, new Set()),
    ).toBe(false);
  });

  it("メールが強制なら手で送付済みにできない", () => {
    expect(canMarkSentManually(all, on)).toBe(false);
    expect(canMarkSentManually(all, off)).toBe(true);
    expect(canMarkSentManually(s(), on)).toBe(true);
  });
});

describe("resolveRecipients", () => {
  const parties = [
    {
      name: "株式会社テスト",
      email: "info@example.com",
      contacts: [
        {
          name: "鈴木",
          email: "suzuki@example.com",
          isPrimary: true,
          isActive: true,
        },
      ],
    },
  ];

  it("書類専用の宛先があればそれだけ（1 アドレス = 1 通）", () => {
    const r = resolveRecipients(
      s({
        emailTo: ["a@example.com", "A@example.com"],
        emailCc: ["b@example.com", "a@example.com"],
      }),
      parties,
    );
    expect(r.map((x) => [x.email, x.cc])).toEqual([
      ["a@example.com", false],
      ["b@example.com", true],
    ]);
  });

  it("任意で専用の宛先が無ければ担当者の規則", () => {
    expect(resolveRecipients(s(), parties).map((x) => x.email)).toEqual([
      "suzuki@example.com",
    ]);
  });

  it("強制のモードは推測した宛先へ送らない", () => {
    expect(resolveRecipients(s({ emailMode: "REQUIRED" }), parties)).toEqual(
      [],
    );
  });
});

describe("normalizeEmailList / validateDispatchSetting", () => {
  it("空白・重複を除き、形の悪いものは返す", () => {
    expect(normalizeEmailList([" a@x.jp ", "A@x.jp", "bad", ""])).toEqual({
      emails: ["a@x.jp"],
      invalid: ["bad"],
    });
  });

  it("規則", () => {
    const base = { emailTo: [] as string[], emailCc: [] as string[] };
    expect(
      validateDispatchSetting({ ...base, methods: [], emailMode: null }),
    ).toBe("noMethod");
    expect(
      validateDispatchSetting({ ...base, methods: ["EMAIL"], emailMode: null }),
    ).toBe("emailWithoutMode");
    expect(
      validateDispatchSetting({
        ...base,
        methods: ["POST"],
        emailMode: "OPTIONAL",
      }),
    ).toBe("modeWithoutEmail");
    expect(
      validateDispatchSetting({
        ...base,
        methods: ["EMAIL"],
        emailMode: "REQUIRED",
      }),
    ).toBe("forcedNeedsTo");
    expect(
      validateDispatchSetting({
        methods: ["EMAIL"],
        emailMode: "OPTIONAL",
        emailTo: ["x"],
        emailCc: [],
      }),
    ).toBe("invalidEmail");
    expect(
      validateDispatchSetting({
        methods: ["EMAIL", "POST"],
        emailMode: "REQUIRED_ON_ISSUE",
        emailTo: ["a@x.jp"],
        emailCc: [],
      }),
    ).toBeNull();
  });
});
