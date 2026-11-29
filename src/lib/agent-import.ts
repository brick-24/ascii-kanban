import type { Priority } from "@/components/board/board-data";

export type BoardImportCard = {
  title: string;
  description?: string;
  priority?: Priority;
};

export type BoardImportList = {
  title: string;
  cards?: BoardImportCard[];
};

export type BoardImportLooseCard = {
  list?: string;
  title: string;
  description?: string;
  priority?: Priority;
};

export type BoardImportPayload = {
  project?: string;
  lists?: BoardImportList[];
  cards?: BoardImportLooseCard[];
};

export type ValidateImportResult =
  | {
      ok: true;
      payload: BoardImportPayload;
      cardCount: number;
      listCount: number;
    }
  | {
      ok: false;
      error: string;
    };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateCard(
  raw: unknown,
  path: string,
  allowList: boolean,
): { ok: true; card: BoardImportLooseCard } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: `${path} must be an object` };
  }

  const rawTitle = raw["title"];
  if (typeof rawTitle !== "string" || rawTitle.trim().length === 0) {
    return { ok: false, error: `${path}.title must be a non-empty string` };
  }

  const card: BoardImportLooseCard = { title: rawTitle.trim() };

  const rawDescription = raw["description"];
  if (rawDescription !== undefined) {
    if (typeof rawDescription !== "string") {
      return { ok: false, error: `${path}.description must be a string` };
    }
    card.description = rawDescription;
  }

  const rawPriority = raw["priority"];
  if (rawPriority !== undefined) {
    if (typeof rawPriority !== "string") {
      return { ok: false, error: `${path}.priority must be one of: low, medium, high` };
    }
    const normalized = rawPriority.trim().toLowerCase();
    if (normalized !== "low" && normalized !== "medium" && normalized !== "high") {
      return { ok: false, error: `${path}.priority must be one of: low, medium, high` };
    }
    card.priority = normalized;
  }

  if (allowList) {
    const rawList = raw["list"];
    if (rawList !== undefined) {
      if (typeof rawList !== "string" || rawList.trim().length === 0) {
        return { ok: false, error: `${path}.list must be a non-empty string` };
      }
      card.list = rawList.trim();
    }
  }

  return { ok: true, card };
}

export function validateImportPayload(input: unknown): ValidateImportResult {
  if (!isPlainObject(input)) {
    return { ok: false, error: "Payload must be a JSON object" };
  }

  const payload: BoardImportPayload = {};

  const rawProject = input["project"];
  if (rawProject !== undefined) {
    if (typeof rawProject !== "string" || rawProject.trim().length === 0) {
      return { ok: false, error: "project must be a non-empty string" };
    }
    payload.project = rawProject.trim();
  }

  let cardCount = 0;
  let listCount = 0;

  const rawLists = input["lists"];
  if (rawLists !== undefined) {
    if (!Array.isArray(rawLists)) {
      return { ok: false, error: "lists must be an array" };
    }

    const lists: BoardImportList[] = [];
    for (let i = 0; i < rawLists.length; i++) {
      const rawList = rawLists[i];
      if (!isPlainObject(rawList)) {
        return { ok: false, error: `lists[${i}] must be an object` };
      }

      const rawTitle = rawList["title"];
      if (typeof rawTitle !== "string" || rawTitle.trim().length === 0) {
        return { ok: false, error: `lists[${i}].title must be a non-empty string` };
      }

      const list: BoardImportList = { title: rawTitle.trim() };
      const rawListCards = rawList["cards"];
      if (rawListCards !== undefined) {
        if (!Array.isArray(rawListCards)) {
          return { ok: false, error: `lists[${i}].cards must be an array` };
        }
        const cards: BoardImportCard[] = [];
        for (let j = 0; j < rawListCards.length; j++) {
          const cardRes = validateCard(rawListCards[j], `lists[${i}].cards[${j}]`, false);
          if (!cardRes.ok) return cardRes;
          cards.push(cardRes.card);
        }
        list.cards = cards;
        cardCount += cards.length;
      }

      lists.push(list);
    }

    payload.lists = lists;
    listCount = lists.length;
  }

  const rawCards = input["cards"];
  if (rawCards !== undefined) {
    if (!Array.isArray(rawCards)) {
      return { ok: false, error: "cards must be an array" };
    }

    const cards: BoardImportLooseCard[] = [];
    for (let i = 0; i < rawCards.length; i++) {
      const cardRes = validateCard(rawCards[i], `cards[${i}]`, true);
      if (!cardRes.ok) return cardRes;
      cards.push(cardRes.card);
    }

    payload.cards = cards;
    cardCount += cards.length;
  }

  if (listCount === 0 && cardCount === 0) {
    return { ok: false, error: "Payload must include at least one list or card" };
  }

  return {
    ok: true,
    payload,
    cardCount,
    listCount,
  };
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(encoded: string): Uint8Array | null {
  if (!encoded || !/^[A-Za-z0-9_-]+$/.test(encoded)) {
    return null;
  }
  const padLength = (4 - (encoded.length % 4)) % 4;
  const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat(padLength);
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export function encodeImportPayload(payload: BoardImportPayload): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  return bytesToBase64Url(bytes);
}

export function decodeImportPayload(encoded: string): BoardImportPayload | null {
  const bytes = base64UrlToBytes(encoded.trim());
  if (!bytes) return null;

  try {
    const json = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const parsed: unknown = JSON.parse(json);
    const validated = validateImportPayload(parsed);
    return validated.ok ? validated.payload : null;
  } catch {
    return null;
  }
}
