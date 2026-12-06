// COOP_ORIGIN lists the live site's browser origins, comma-separated
// (scheme and host, no path), so an old address keeps working during a move.
export function originAllowed(list: string, origin: string | null): boolean {
  return origin !== null && list.split(",").map((o) => o.trim()).filter(Boolean).includes(origin);
}
