import { createFileRoute } from "@tanstack/react-router";
import { encodeImportPayload, validateImportPayload } from "@/lib/agent-import";

export const MAX_ENCODED_IMPORT_LENGTH = 16384;

export function handleImportGet(request: Request): Response {
  const origin = new URL(request.url).origin;
  const endpoint = `${origin}/api/import`;

  return Response.json({
    endpoint,
    method: "POST",
    description:
      "Validate and encode a kanban board JSON payload into a shareable Shark Board import URL.",
    maxEncodedLength: MAX_ENCODED_IMPORT_LENGTH,
    schema: {
      project: "string (optional) - target project name, matched case-insensitively or created",
      lists: [
        {
          title: "string (required)",
          cards: [
            {
              title: "string (required)",
              description: "string (optional)",
              priority: "low | medium | high (optional)",
            },
          ],
        },
      ],
      cards: [
        {
          list: "string (optional) - target list title, defaults to first list",
          title: "string (required)",
          description: "string (optional)",
          priority: "low | medium | high (optional)",
        },
      ],
    },
    exampleCurl: `curl -X POST ${endpoint} -H "Content-Type: application/json" -d '{"project":"Launch","lists":[{"title":"Backlog","cards":[{"title":"Ship v1","description":"Deploy to Vercel","priority":"high"}]}]}'`,
  });
}

export async function handleImportPost(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const validated = validateImportPayload(body);
  if (!validated.ok) {
    return Response.json({ error: validated.error }, { status: 400 });
  }

  const encoded = encodeImportPayload(validated.payload);
  if (encoded.length > MAX_ENCODED_IMPORT_LENGTH) {
    return Response.json(
      {
        error: `Encoded payload exceeds maximum length of ${MAX_ENCODED_IMPORT_LENGTH} characters`,
      },
      { status: 400 },
    );
  }

  const origin = new URL(request.url).origin;
  return Response.json({
    url: `${origin}/board?import=${encoded}`,
    cardCount: validated.cardCount,
    listCount: validated.listCount,
  });
}

export const Route = createFileRoute("/api/import")({
  server: {
    handlers: {
      GET: ({ request }) => handleImportGet(request),
      POST: ({ request }) => handleImportPost(request),
    },
  },
});
