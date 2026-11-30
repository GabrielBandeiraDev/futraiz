import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/local")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleLocalRequest } = await import("@/server/sqlite/local-db.server");
        return handleLocalRequest(request);
      },
    },
  },
});
