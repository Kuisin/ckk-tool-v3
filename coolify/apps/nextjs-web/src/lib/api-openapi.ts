/**
 * api-openapi.ts — OpenAPI 3.1 文書の組み立て（純粋）。
 *
 * `api-resources.ts` の登録簿から作る。**手書きの文書を別に持たない** —
 * 2 つ書けば必ず離れていくので、口の一覧・権限・並び順は登録簿 1 本にする。
 *
 * 依存は増やしていない（zod 4 の `z.toJSONSchema()` があるが、応答の
 * 全フィールドまで zod で二重定義すると DTO と離れるので使っていない。
 * ここが約束するのは**封筒・引数・誤り・どの口に何の権限が要るか**まで）。
 */

import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "./api-pagination-core";
import { PROBLEM_STATUS, PROBLEM_TITLES } from "./api-problem-core";
import { API_RESOURCES } from "./api-resources";
import {
  type AuditRowLike,
  buildEventPayload,
  listWebhookEventTypes,
  MAX_ATTEMPTS,
  RETRY_DELAYS_SEC,
} from "./webhook-core";

const DESCRIPTION = `Read-only access to CKK business data, plus outbound webhooks.

**Authentication** — \`Authorization: Bearer <token>\`. Every failure returns the
same 401 body; the reason is recorded server-side only, so that the response
cannot be used to probe whether a token exists.

**Paging** — keyset, never OFFSET. Follow \`page.nextCursor\` until
\`page.hasMore\` is false. Cursors are opaque; do not parse them.

**Incremental sync** — keep \`syncedAt\` from the response and pass it back as
\`?updatedSince=\`. The bound is inclusive, so a row may be delivered more than
once: **process deliveries idempotently**.

**Deletions** are invisible to \`updatedSince\`. Poll \`/deletions\` as well.

**Identifiers** — every numbered document (quote, order acceptance, order line,
work order, delivery order, delivery note, invoice) is identified by **one**
value, \`id\` = \`<companyCode>~<number>\`, e.g. \`CKK~QOT-2026-00001\` or
\`CKK~ORD-2026-00042-01\` for an order line. Document numbers are sequential per
issuing company *and* fiscal year, so the number alone is not unique; together
with the company code it is unique everywhere — the list endpoints, every
reference field (\`acceptanceId\`, \`workOrderId\`, \`orderLineId\`,
\`deliveryOrderId\`, \`invoiceId\`, \`referenceId\`), \`/deletions\` and the
webhook \`resource.id\` all use this same value. \`~\` is not reserved in URLs,
so the id fits in a single path segment as is. \`companyCode\` and \`number\`
are returned too, as its two parts for display. Row UUIDs are not exposed.
Master data (business partners, products, materials, material types, sites,
storage locations) keeps its own primary key — masters are shared across
companies and are not numbered per fiscal year. Rows without a number of their
own keep their row id: billing closings, stock rows, ledger rows, and child rows
embedded in a document (\`items[].id\`, \`steps[].id\`).
Order lines appear in \`/order-lines\` only once they have a line number
(assigned when the acceptance is confirmed, never changed afterwards).

**Breaking change, 2026-11-29 — document ids** — \`id\` and the reference
fields of documents used to be row UUIDs, the webhook \`resource.id\` used to
be the bare number and a separate \`key\` (\`CKK/ORD-…\`) carried the unique
key. All of them are now the single \`CKK~…\` id; \`key\`, \`docNumber\`,
\`acceptanceNumber\`, \`deliveryOrderNumber\`, \`invoiceNumber\` and
\`referenceCompanyCode\` were removed. Re-sync documents from scratch.

**Breaking change, 2026-09-20 — product and material ids** — products and
materials became one master table. The endpoints, their field names and their
shapes are unchanged, but the *values* of \`/products.id\`, \`/materials.id\` and
every reference to them (\`productId\`, \`materialId\` on order lines, work orders,
delivery orders, delivery notes and the inventory endpoints) are now item ids.
Old ids and cursors issued before that date resolve to a **different row**
rather than to nothing, because all three id sequences are dense. Re-sync every
affected resource from scratch, and re-match by \`/materials.code\` or
\`/products.number\` rather than by the stored id.

**New enum value, 2026-10-18 — \`REGRIND\`** — regrinding (reworking a tool the
customer already owns) now flows through the ordinary documents, so
\`/order-lines.orderType\` can return \`REGRIND\` and \`/work-orders.type\` can
return \`REGRIND\` alongside \`FROM_STOCK\` and \`MANUFACTURE\`. Nothing was
removed and no shape changed, but a client that switches on these values
**without a default branch will not recognise the new one**. On a regrind order
line \`productId\` is the *service* being sold, not the tool: the tool is a
separate field and is not exposed here yet.

**Outbound webhooks** — business changes are also *pushed* to endpoints an
administrator registers (XA11), signed per the Standard Webhooks scheme
(\`webhook-id\`, \`webhook-timestamp\`, \`webhook-signature\`). An event is a
**signal, not a payload**: it names the resource and what changed, never the
values. Pull the row from the matching list endpoint. Delivery is at-least-once
with retries, so treat \`webhook-id\` as an idempotency key, and keep polling as
the safety net — see the \`webhooks\` section of this document.

Values are returned raw: enum values (not labels), multilingual fields as
\`{ ja, en, ... }\` objects, timestamps as RFC 3339 UTC. There is no viewer, so
nothing is localized or formatted for display.`;

function listParameters() {
  return [
    {
      name: "limit",
      in: "query",
      description: `Rows per page (default ${DEFAULT_PAGE_SIZE}, capped at ${MAX_PAGE_SIZE}).`,
      required: false,
      schema: { type: "integer", minimum: 1, maximum: MAX_PAGE_SIZE },
    },
    {
      name: "cursor",
      in: "query",
      description:
        "Opaque cursor from the previous response's page.nextCursor. A malformed cursor returns 400 rather than silently restarting.",
      required: false,
      schema: { type: "string" },
    },
    {
      name: "updatedSince",
      in: "query",
      description:
        "RFC 3339 timestamp — normally the syncedAt of the previous sync. Inclusive bound.",
      required: false,
      schema: { type: "string", format: "date-time" },
    },
  ];
}

function problemSchema() {
  return {
    type: "object",
    required: ["type", "title", "status", "code"],
    properties: {
      type: { type: "string" },
      title: { type: "string" },
      status: { type: "integer" },
      code: { type: "string", enum: Object.keys(PROBLEM_TITLES) },
      detail: { type: "string" },
      instance: { type: "string" },
    },
  };
}

function envelopeSchema() {
  return {
    type: "object",
    required: ["data", "page", "syncedAt"],
    properties: {
      data: { type: "array", items: { type: "object" } },
      page: {
        type: "object",
        required: ["nextCursor", "hasMore"],
        properties: {
          nextCursor: { type: ["string", "null"] },
          hasMore: { type: "boolean" },
        },
      },
      syncedAt: {
        type: "string",
        format: "date-time",
        description:
          "The database clock at read time. Pass this back as ?updatedSince= next time — never compute it from the caller's clock.",
      },
    },
  };
}

function deletionsSchema() {
  return {
    type: "object",
    required: ["data", "lastEventId", "hasMore"],
    properties: {
      data: {
        type: "array",
        items: {
          type: "object",
          required: ["eventId", "resource", "id", "number", "deletedAt"],
          properties: {
            eventId: { type: "string" },
            resource: {
              type: "string",
              description:
                "Table name of the deleted row (`delivery_orders`, `plants` …).",
            },
            id: {
              type: ["string", "integer", "null"],
              description:
                "The deleted row's `id` — the same value the list endpoints return (`CKK~DOR-2026-00003` for documents, the primary key for master data). Match your synced rows by this. null only for old records that kept the bare number without its company.",
            },
            number: {
              type: ["string", "null"],
              description:
                "Display number (`DOR-2026-00003`) — the second half of a document `id`; null for master data. Do not identify rows by it.",
            },
            deletedAt: { type: "string", format: "date-time" },
          },
        },
      },
      lastEventId: {
        type: "string",
        description: "Pass back as ?sinceEventId= next time.",
      },
      hasMore: { type: "boolean" },
    },
  };
}

const ERROR_RESPONSES = {
  "400": {
    description: `${PROBLEM_TITLES.invalid_cursor} (${PROBLEM_STATUS.invalid_cursor})`,
    content: {
      "application/problem+json": {
        schema: { $ref: "#/components/schemas/Problem" },
      },
    },
  },
  "401": {
    description:
      "Unauthorized. Identical for every cause (missing, malformed, unknown, revoked, expired, IP-denied, suspended).",
    content: {
      "application/problem+json": {
        schema: { $ref: "#/components/schemas/Problem" },
      },
    },
  },
  "403": {
    description: "Forbidden. States the permission code and action required.",
    content: {
      "application/problem+json": {
        schema: { $ref: "#/components/schemas/Problem" },
      },
    },
  },
  "429": {
    description: "Too many authentication failures from this source address.",
    content: {
      "application/problem+json": {
        schema: { $ref: "#/components/schemas/Problem" },
      },
    },
  },
} as const;

const SAMPLE_TIME = new Date("2026-09-10T04:11:52.881Z");

/** 例に載せる番号（書類の資源だけ）。 */
const SAMPLE_NUMBERS: Record<string, string> = {
  order_acceptances: "ORD-2026-00042",
  order_lines: "ORD-2026-00042-01",
  work_orders: "WOR-2026-00012",
  quotes: "QOT-2026-00007",
  delivery_orders: "DOR-2026-00003",
  delivery_notes: "DRN-2026-00003",
  invoices: "INV-2026-00005",
};

/** 例の監査行の record_id / record_key（実際の記録と同じ形）。 */
function sampleRecord(table: string): {
  recordId: string;
  recordKey: string;
} {
  const n = SAMPLE_NUMBERS[table];
  if (table === "work_orders") {
    // 指示書は record_id がロット番号、record_key が行の uuid。
    return {
      recordId: "4711",
      recordKey: "0b0e7c1e-0000-4000-8000-000000000012",
    };
  }
  if (n) return { recordId: n, recordKey: `CKK/${n}` };
  if (table === "billing_closings") {
    const id = "0b0e7c1e-0000-4000-8000-000000000031";
    return { recordId: id, recordKey: id };
  }
  return { recordId: "12", recordKey: "12" };
}

function webhookEventSchema() {
  return {
    type: "object",
    required: ["id", "type", "apiVersion", "occurredAt", "resource", "links"],
    properties: {
      id: {
        type: "string",
        description:
          "Stable per (audit event, type). Identical on every retry — use it to deduplicate.",
      },
      type: {
        type: "string",
        description: "The event type, e.g. `order_acceptance.updated`.",
      },
      apiVersion: { type: "string", enum: ["v1"] },
      occurredAt: { type: "string", format: "date-time" },
      resource: {
        type: "object",
        required: ["type", "id"],
        properties: {
          type: {
            type: "string",
            description: "Resource name; the prefix of the event type.",
          },
          id: {
            type: ["string", "integer", "null"],
            description:
              "The same `id` the list endpoint returns: `<companyCode>~<number>` for numbered documents (e.g. `CKK~ORD-2026-00042`, unique across issuing companies and fiscal years), the primary key for master data and billing closings.",
          },
        },
      },
      status: {
        type: "object",
        description: "Present only on `.status_changed`.",
        required: ["from", "to"],
        properties: { from: { type: "string" }, to: { type: "string" } },
      },
      changedFields: {
        type: "array",
        items: { type: "string" },
        description:
          "Present only on `.updated`. Field **names** only — values are never included.",
      },
      links: {
        type: "object",
        required: ["list"],
        properties: {
          list: {
            type: "string",
            description:
              "The list endpoint to pull the changed row from, already filtered with `?updatedSince=`.",
          },
        },
      },
    },
  };
}

function webhookHeaders() {
  return [
    {
      name: "webhook-id",
      in: "header",
      required: true,
      description:
        "Message id. The same value on every retry of the same event.",
      schema: { type: "string" },
    },
    {
      name: "webhook-timestamp",
      in: "header",
      required: true,
      description:
        "Unix seconds when this attempt was signed. Reject if it is more than 5 minutes from your clock (replay protection). Changes on every retry.",
      schema: { type: "string" },
    },
    {
      name: "webhook-signature",
      in: "header",
      required: true,
      description:
        "`v1,<base64 HMAC-SHA256>` over `{webhook-id}.{webhook-timestamp}.{raw body}` with the key `base64decode(secret without the whsec_ prefix)`. Verify against the **raw bytes**, before parsing.",
      schema: { type: "string" },
    },
  ];
}

function buildWebhooks(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const e of listWebhookEventTypes()) {
    const action = e.type.slice(e.type.lastIndexOf(".") + 1);
    const before =
      action === "created" ? undefined : { status: "DRAFT", notes: "…" };
    const after =
      action === "deleted"
        ? undefined
        : {
            status: action === "status_changed" ? "CONFIRMED" : "DRAFT",
            notes: "changed",
          };
    const row: AuditRowLike = {
      id: BigInt(1234),
      action:
        action === "created"
          ? "CREATE"
          : action === "deleted"
            ? "DELETE"
            : "UPDATE",
      tableName: e.resource.table,
      ...sampleRecord(e.resource.table),
      beforeData: before,
      afterData: after,
      createdAt: SAMPLE_TIME,
    };
    const example = buildEventPayload(
      row,
      e.type,
      e.resource.table === "work_orders" ? "CKK~WOR-2026-00012" : undefined,
    );
    out[e.type] = {
      post: {
        tags: ["Webhooks"],
        operationId: `webhook_${e.type.replace(/\./g, "_")}`,
        summary: `${e.resource.summary.replace(/\.$/, "")} — ${e.type}`,
        description: [
          e.when,
          `Delivered only if the subscribing API client holds \`${e.resource.permission}:READ\`. The row itself is pulled from \`GET ${e.resource.apiPath}\`.`,
        ].join("\n\n"),
        parameters: webhookHeaders(),
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/WebhookEvent" },
              example,
            },
          },
        },
        responses: {
          "2XX": {
            description: `Acknowledge with any 2xx. Anything else (including redirects, which are not followed) is retried ${MAX_ATTEMPTS - 1} more times after ${RETRY_DELAYS_SEC.join("s, ")}s.`,
          },
        },
      },
    };
  }
  return out;
}

export function buildOpenApiDocument(version: string): Record<string, unknown> {
  const paths: Record<string, unknown> = {
    "/health": {
      get: {
        tags: ["Service"],
        summary: "Liveness. No authentication, no database access.",
        security: [],
        responses: {
          "200": {
            description: "The service is up.",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: { status: { type: "string", enum: ["ok"] } },
                },
              },
            },
          },
          "404": { description: "The API is not enabled in this environment." },
        },
      },
    },
    "/me": {
      get: {
        tags: ["Service"],
        summary:
          "The calling client's identity and effective permission codes. Use it to diagnose a 403 without a support ticket.",
        responses: {
          "200": { description: "The caller." },
          ...ERROR_RESPONSES,
        },
      },
    },
    "/deletions": {
      get: {
        tags: ["Sync"],
        summary:
          "Rows that were deleted. updatedSince cannot see deletions, so poll this too. Out-of-band psql deletions are not observable here.",
        parameters: [
          {
            name: "sinceEventId",
            in: "query",
            description:
              "lastEventId from the previous response. Monotonic integer.",
            required: false,
            schema: { type: "string" },
          },
          listParameters()[0],
        ],
        responses: {
          "200": {
            description: "Deletion events the caller is allowed to see.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Deletions" },
              },
            },
          },
          ...ERROR_RESPONSES,
        },
      },
    },
  };

  for (const r of API_RESOURCES) {
    paths[r.path] = {
      get: {
        tags: ["Resources"],
        summary: r.summary,
        description: [
          `Requires \`${r.permission}:READ\`.`,
          `Row scope: ${r.scope}`,
          `Ordered by \`${r.orderField}\` then the row id.`,
        ].join("\n\n"),
        parameters: listParameters(),
        responses: {
          "200": {
            description: "A page of results.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Envelope" },
              },
            },
          },
          ...ERROR_RESPONSES,
        },
      },
    };
  }

  return {
    openapi: "3.1.0",
    info: {
      title: "CKK external API",
      version,
      description: DESCRIPTION,
    },
    servers: [{ url: "/api/v1" }],
    security: [{ bearerAuth: [] }],
    tags: [
      { name: "Service", description: "Liveness and caller identity." },
      {
        name: "Resources",
        description:
          "Business data, read with keyset paging and incremental sync.",
      },
      {
        name: "Sync",
        description: "Companion endpoints for incremental sync.",
      },
      {
        name: "Webhooks",
        description:
          "Events pushed to your endpoint. Each is a signal; pull the data from Resources.",
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: { type: "http", scheme: "bearer" },
      },
      schemas: {
        Problem: problemSchema(),
        Envelope: envelopeSchema(),
        WebhookEvent: webhookEventSchema(),
        Deletions: deletionsSchema(),
      },
    },
    paths,
    webhooks: buildWebhooks(),
  };
}
