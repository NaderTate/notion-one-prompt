// Client-generated ids so optimistic creates need no server round-trip to
// learn the id (the server accepts the supplied id). Any unique string works
// for the Prisma String id columns.
export function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return "c" + crypto.randomUUID().replace(/-/g, "");
  }
  return "c" + Math.random().toString(36).slice(2) + Date.now().toString(36);
}
