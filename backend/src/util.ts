// Small shared utilities: fractional ordering + random ids.
import { randomBytes } from "node:crypto";

/** Position used when appending after the current maximum. */
export function positionAfter(max: number | null): number {
  return (max ?? 0) + 1;
}

/** Midpoint position for inserting between two siblings. */
export function positionBetween(a: number | null, b: number | null): number {
  if (a == null && b == null) return 1;
  if (a == null) return (b as number) - 1;
  if (b == null) return (a as number) + 1;
  return (a + b) / 2;
}

/** URL-safe random token (used for invitations and public share ids). */
export function randomToken(bytes = 24): string {
  return randomBytes(bytes).toString("base64url");
}

/** Unguessable public page id that does not expose internal ids. */
export function randomPublicId(): string {
  return randomBytes(12).toString("base64url");
}
