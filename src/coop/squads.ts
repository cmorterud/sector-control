// Open co-op squads: anyone on the live site can raise a squad, which is a
// room with a fresh random name, and bring friends in with its invite link.
// The name is the only key, so it is long enough that nobody guesses one
// (12 letters from 32: about 60 bits), and its shape keeps it apart from the
// private test room and the pipeline's rooms.
export const squadRoomPattern = /^sq-[a-km-np-z2-9]{12}$/;
const alphabet = "abcdefghijkmnpqrstuvwxyz23456789";

export const isSquadRoom = (room: string) => squadRoomPattern.test(room);

/** A new squad's room name; `random` fills bytes (crypto.getRandomValues in browsers). */
export function newSquadRoom(random: (bytes: Uint8Array) => Uint8Array = bytes => crypto.getRandomValues(bytes)): string {
  const bytes = random(new Uint8Array(12));
  let name = "sq-";
  for (const byte of bytes) name += alphabet[byte % alphabet.length];
  return name;
}

/** The landing page's link that raises a squad on this battlefield and side. */
export function squadLink(path: string, room: string, map: string, side: string): string {
  const query = new URLSearchParams({ coop: room, map, side });
  return `${path}?${query}`;
}
