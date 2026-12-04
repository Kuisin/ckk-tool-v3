/**
 * document-dispatch-settings.ts — 取引先の「書類の送付」タブの材料。server-only.
 *
 * 書類種別ごとに、この取引先の設定（無ければ null）と、親の取引先の設定
 * （支店のとき。この取引先に設定が無いと親の設定が効く）を返す。
 */

import "server-only";

import { prisma } from "./db";
import type { DispatchMethod, EmailMode } from "./document-dispatch-core";
import {
  PORTAL_DOCUMENT_TYPES,
  type PortalDocumentType,
} from "./portal-documents-core";

export interface DispatchSettingView {
  methods: DispatchMethod[];
  emailMode: EmailMode | null;
  emailTo: string[];
  emailCc: string[];
  mailOpenTracking: boolean;
}

export interface PartnerDispatchSettings {
  own: Record<PortalDocumentType, DispatchSettingView | null>;
  /** 支店のとき、親の取引先の設定（この取引先に無ければこちらが効く）。 */
  parent: Record<PortalDocumentType, DispatchSettingView | null> | null;
}

function toView(r: {
  methods: string[];
  emailMode: string | null;
  emailTo: string[];
  emailCc: string[];
  mailOpenTracking: boolean;
}): DispatchSettingView {
  return {
    methods: r.methods as DispatchMethod[],
    emailMode: r.emailMode as EmailMode | null,
    emailTo: r.emailTo,
    emailCc: r.emailCc,
    mailOpenTracking: r.mailOpenTracking,
  };
}

export async function loadPartnerDispatchSettings(
  bpId: string,
): Promise<PartnerDispatchSettings> {
  const bp = await prisma.businessPartner.findUnique({
    where: { id: bpId },
    select: { parentId: true },
  });
  const ids = [bpId, ...(bp?.parentId ? [bp.parentId] : [])];
  const rows = await prisma.bpDocumentDispatchSetting.findMany({
    where: { bpId: { in: ids } },
  });
  const pick = (id: string) =>
    Object.fromEntries(
      PORTAL_DOCUMENT_TYPES.map((t) => {
        const r = rows.find((x) => x.bpId === id && x.resourceType === t);
        return [t, r ? toView(r) : null];
      }),
    ) as Record<PortalDocumentType, DispatchSettingView | null>;
  return {
    own: pick(bpId),
    parent: bp?.parentId ? pick(bp.parentId) : null,
  };
}
