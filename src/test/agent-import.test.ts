import { describe, expect, it } from "vitest";
import {
  decodeImportPayload,
  encodeImportPayload,
  validateImportPayload,
  type BoardImportPayload,
} from "@/lib/agent-import";
import { handleImportGet, handleImportPost, MAX_ENCODED_IMPORT_LENGTH } from "@/routes/api/import";

describe("agent-import", () => {
  describe("encodeImportPayload / decodeImportPayload", () => {
    it("roundtrips lists, nested cards, loose cards, and multiline descriptions", () => {
      const payload: BoardImportPayload = {
        project: "Deep Sea",
        lists: [
          {
            title: "Backlog - Planning",
            cards: [
              {
                title: "Deploy release",
                description: "Release notes, checklist, and rollback steps",
                priority: "high",
              },
              { title: "Verify", priority: "low" },
            ],
          },
        ],
        cards: [
          {
            list: "In Progress",
            title: "Fix sonar drift",
            description: "Line 1\nLine 2",
            priority: "medium",
          },
        ],
      };

      const encoded = encodeImportPayload(payload);
      expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(encoded).not.toContain("=");

      const decoded = decodeImportPayload(encoded);
      expect(decoded).toEqual(payload);
    });

    it("returns null for malformed, non-base64url, or invalid payloads", () => {
      expect(decodeImportPayload("")).toBeNull();
      expect(decodeImportPayload("   ")).toBeNull();
      expect(decodeImportPayload("not+valid/base64=")).toBeNull();
      expect(decodeImportPayload("!!!")).toBeNull();

      // Valid base64url for "{}" which fails validateImportPayload (empty)
      const emptyObjEncoded = btoa("{}").replace(/=+$/, "");
      expect(decodeImportPayload(emptyObjEncoded)).toBeNull();

      // Valid base64url for invalid JSON
      const badJsonEncoded = btoa("{bad json").replace(/=+$/, "");
      expect(decodeImportPayload(badJsonEncoded)).toBeNull();
    });
  });

  describe("validateImportPayload", () => {
    it("accepts valid payload and trims strings", () => {
      const res = validateImportPayload({
        project: "  Alpha  ",
        lists: [
          {
            title: "  Todo  ",
            cards: [{ title: "  Task 1  ", description: "  keep me  " }],
          },
        ],
        cards: [{ list: "  Done  ", title: "  Task 2  " }],
      });

      expect(res).toEqual({
        ok: true,
        payload: {
          project: "Alpha",
          lists: [
            {
              title: "Todo",
              cards: [{ title: "Task 1", description: "  keep me  " }],
            },
          ],
          cards: [{ list: "Done", title: "Task 2" }],
        },
        cardCount: 2,
        listCount: 1,
      });
    });

    it("accepts flat cards without lists or project", () => {
      const res = validateImportPayload({
        cards: [{ title: "Single task" }],
      });

      expect(res).toEqual({
        ok: true,
        payload: {
          cards: [{ title: "Single task" }],
        },
        cardCount: 1,
        listCount: 0,
      });
    });

    it("rejects non-objects and empty payloads", () => {
      expect(validateImportPayload(null).ok).toBe(false);
      expect(validateImportPayload([]).ok).toBe(false);
      expect(validateImportPayload("str").ok).toBe(false);
      expect(validateImportPayload({}).ok).toBe(false);
      expect(validateImportPayload({ project: "Only Project" }).ok).toBe(false);
      expect(validateImportPayload({ lists: [], cards: [] }).ok).toBe(false);
    });

    it("rejects invalid field types and blank titles", () => {
      expect(validateImportPayload({ project: "   ", cards: [{ title: "A" }] }).ok).toBe(false);
      expect(validateImportPayload({ project: 123, cards: [{ title: "A" }] }).ok).toBe(false);
      expect(validateImportPayload({ lists: "nope" }).ok).toBe(false);
      expect(validateImportPayload({ lists: [null] }).ok).toBe(false);
      expect(validateImportPayload({ lists: [{ title: "  " }] }).ok).toBe(false);
      expect(validateImportPayload({ lists: [{ title: "Todo", cards: "nope" }] }).ok).toBe(false);
      expect(validateImportPayload({ lists: [{ title: "Todo", cards: [{ title: "" }] }] }).ok).toBe(
        false,
      );
      expect(
        validateImportPayload({
          lists: [{ title: "Todo", cards: [{ title: "Ok", description: 42 }] }],
        }).ok,
      ).toBe(false);
      expect(validateImportPayload({ cards: "nope" }).ok).toBe(false);
      expect(validateImportPayload({ cards: [{ title: "Ok", list: "  " }] }).ok).toBe(false);
      expect(validateImportPayload({ cards: [{ title: "Ok", list: 99 }] }).ok).toBe(false);
    });

    it("accepts valid priorities, normalizes case/whitespace, and rejects invalid priorities", () => {
      const valid = validateImportPayload({
        lists: [
          {
            title: "Sprint",
            cards: [
              { title: "A", priority: "low" },
              { title: "B", priority: "  MEDIUM " },
            ],
          },
        ],
        cards: [{ title: "C", priority: "HiGh" }],
      });

      expect(valid).toEqual({
        ok: true,
        payload: {
          lists: [
            {
              title: "Sprint",
              cards: [
                { title: "A", priority: "low" },
                { title: "B", priority: "medium" },
              ],
            },
          ],
          cards: [{ title: "C", priority: "high" }],
        },
        cardCount: 3,
        listCount: 1,
      });

      for (const bad of ["urgent", "", "   ", 1, null, {}]) {
        const nestedBad = validateImportPayload({
          lists: [{ title: "T", cards: [{ title: "C", priority: bad }] }],
        });
        expect(nestedBad.ok).toBe(false);
        if (!nestedBad.ok) expect(nestedBad.error).toContain("priority");

        const looseBad = validateImportPayload({
          cards: [{ title: "C", priority: bad }],
        });
        expect(looseBad.ok).toBe(false);
        if (!looseBad.ok) expect(looseBad.error).toContain("priority");
      }
    });
  });

  describe("/api/import handlers", () => {
    it("GET returns instructions, schema, and exampleCurl with request origin", async () => {
      const req = new Request("https://shark-board.vercel.app/api/import", { method: "GET" });
      const res = handleImportGet(req);
      expect(res.status).toBe(200);

      const data = (await res.json()) as {
        endpoint: string;
        method: string;
        maxEncodedLength: number;
        schema: Record<string, unknown>;
        exampleCurl: string;
      };
      expect(data.endpoint).toBe("https://shark-board.vercel.app/api/import");
      expect(data.method).toBe("POST");
      expect(data.maxEncodedLength).toBe(MAX_ENCODED_IMPORT_LENGTH);
      expect(data.exampleCurl).toContain("https://shark-board.vercel.app/api/import");
      expect(data.schema).toBeDefined();
    });

    it("POST encodes valid payload and returns import URL and counts", async () => {
      const payload = {
        project: "Agent Ops",
        lists: [{ title: "Backlog", cards: [{ title: "First", priority: "high" }] }],
        cards: [{ title: "Second", priority: "low" }],
      };
      const req = new Request("https://shark-board.vercel.app/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const res = await handleImportPost(req);
      expect(res.status).toBe(200);

      const data = (await res.json()) as { url: string; cardCount: number; listCount: number };
      expect(data.cardCount).toBe(2);
      expect(data.listCount).toBe(1);
      expect(data.url.startsWith("https://shark-board.vercel.app/board?import=")).toBe(true);

      const encoded = new URL(data.url).searchParams.get("import") ?? "";
      expect(decodeImportPayload(encoded)).toEqual(payload);
    });

    it("POST returns 400 for invalid JSON, invalid payload, or oversized payload", async () => {
      const badJsonReq = new Request("https://shark-board.vercel.app/api/import", {
        method: "POST",
        body: "{not-json",
      });
      expect((await handleImportPost(badJsonReq)).status).toBe(400);

      const invalidPayloadReq = new Request("https://shark-board.vercel.app/api/import", {
        method: "POST",
        body: JSON.stringify({}),
      });
      expect((await handleImportPost(invalidPayloadReq)).status).toBe(400);

      const hugeReq = new Request("https://shark-board.vercel.app/api/import", {
        method: "POST",
        body: JSON.stringify({
          cards: [{ title: "Huge", description: "x".repeat(MAX_ENCODED_IMPORT_LENGTH) }],
        }),
      });
      const hugeRes = await handleImportPost(hugeReq);
      expect(hugeRes.status).toBe(400);
      const hugeData = (await hugeRes.json()) as { error: string };
      expect(hugeData.error).toContain("16384");
    });
  });
});
