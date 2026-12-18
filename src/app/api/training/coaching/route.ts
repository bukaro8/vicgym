// Older cached clients can still address this route. It must never call a provider.
export function POST() {
  return Response.json(
    {
      error:
        "AI chat has been replaced by progression suggestions in your workout.",
    },
    { status: 410, headers: { "Cache-Control": "no-store" } },
  );
}
