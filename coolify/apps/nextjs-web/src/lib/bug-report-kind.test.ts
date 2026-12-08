import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BUG_REPORT_CATEGORIES,
  BUG_REPORT_CATEGORY_TREE,
  isValidBugReportKind,
} from "./bug-report-kind";

const LOCALES = ["ja", "en", "zh"] as const;
function messages(locale: string) {
  return JSON.parse(
    readFileSync(join(__dirname, "../../messages", `${locale}.json`), "utf8"),
  );
}

describe("bug report category tree", () => {
  it("every category and sub-category has a label in ja/en/zh (and nothing extra)", () => {
    for (const locale of LOCALES) {
      const tree = messages(locale).layout.bugReportModal.categoryTree;
      expect(Object.keys(tree).sort()).toEqual(
        [...BUG_REPORT_CATEGORIES].sort(),
      );
      for (const c of BUG_REPORT_CATEGORIES) {
        expect(tree[c].label, `${locale} ${c}.label`).toBeTruthy();
        expect(tree[c].hint, `${locale} ${c}.hint`).toBeTruthy();
        expect(Object.keys(tree[c].subs).sort()).toEqual(
          [...BUG_REPORT_CATEGORY_TREE[c]].sort(),
        );
        for (const v of Object.values(tree[c].subs)) expect(v).toBeTruthy();
      }
    }
  });

  it("every category with sub-categories ends with 'other'", () => {
    for (const c of BUG_REPORT_CATEGORIES) {
      const subs = BUG_REPORT_CATEGORY_TREE[c] as readonly string[];
      if (subs.length > 0) expect(subs.at(-1)).toBe("other");
    }
  });

  it("validates the (category, sub-category) pair", () => {
    expect(isValidBugReportKind("operation", "cannot-save")).toBe(true);
    expect(isValidBugReportKind("operation", null)).toBe(false);
    expect(isValidBugReportKind("operation", "slow")).toBe(false);
    expect(isValidBugReportKind("other", null)).toBe(true);
    expect(isValidBugReportKind("other", "x")).toBe(false);
    expect(isValidBugReportKind("toString", null)).toBe(false);
  });
});
