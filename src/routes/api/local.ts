import { createFileRoute } from "@tanstack/react-router";

function allowedOrigin(origin: string | null): string | null {
  if (!origin) return null;
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return null;
  }
  const host = url.hostname;
  if (host === "futraiz.onrender.com" || host === "localhost" || host === "127.0.0.1") return origin;
  if (url.protocol === "https:" && host.endsWith(".vercel.app")) return origin;
  return null;
}

function withCors(request: Request, response: Response): Response {
  const origin = allowedOrigin(request.headers.get("origin"));
  if (!origin) return response;
  const headers = new Headers(response.headers);
  headers.set("access-control-allow-origin", origin);
  headers.set("vary", "origin");
  headers.set("access-control-allow-methods", "POST, OPTIONS");
  headers.set("access-control-allow-headers", "authorization, content-type");
  headers.set("access-control-max-age", "86400");
  return new Response(response.body, { status: response.status, headers });
}

export const Route = createFileRoute("/api/local")({
  server: {
    handlers: {
      OPTIONS: ({ request }) => withCors(request, new Response(null, { status: 204 })),
      POST: async ({ request }) => {
        const { handleLocalRequest } = await import("@/server/sqlite/local-db.server");
        return withCors(request, await handleLocalRequest(request));
      },
    },
  },
});
