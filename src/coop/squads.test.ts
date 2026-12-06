import { describe, expect, it } from "vitest";
import { isSquadRoom, newSquadRoom, squadLink } from "./squads";
import { liveRoom, roomAllowed } from "../../worker/access";

const test = "a".repeat(24);
const live = { COOP_ORIGIN: "https://bellummagnum.com,https://codymorterud.com", COOP_TEST_ROOM: test };
const site = "https://bellummagnum.com";

describe("open co-op squads", () => {
  it("names a squad with 12 unguessable letters in its own shape", () => {
    const room = newSquadRoom();
    expect(room).toMatch(/^sq-[a-km-np-z2-9]{12}$/);
    expect(isSquadRoom(room)).toBe(true);
    expect(newSquadRoom()).not.toBe(room);
    expect(newSquadRoom(bytes => bytes.fill(0))).toBe("sq-aaaaaaaaaaaa");
    expect(newSquadRoom(bytes => bytes.fill(255))).toBe("sq-999999999999");
    for (const room of ["sq-short", "sq-AAAAAAAAAAAA", "sq-oooooooooooo", "squad-room", test]) expect(isSquadRoom(room)).toBe(false);
  });

  it("links the squad to its battlefield and side", () => {
    expect(squadLink("/", "sq-abcdefghijkm", "verdun", "red")).toBe("/?coop=sq-abcdefghijkm&map=verdun&side=red");
  });

  it("opens any squad on the live site, from the site's origins only", () => {
    expect(roomAllowed(live, "sq-abcdefghijkm", site, "bellummagnum.com")).toBe(true);
    expect(roomAllowed(live, "sq-abcdefghijkm", "https://codymorterud.com", "bellummagnum.com")).toBe(true);
    expect(roomAllowed(live, "sq-abcdefghijkm", "https://evil.example", "bellummagnum.com")).toBe(false);
    expect(roomAllowed(live, "sq-abcdefghijkm", null, "bellummagnum.com")).toBe(false);
    expect(roomAllowed(live, "fort-test", site, "bellummagnum.com")).toBe(false);
  });

  it("keeps the private test rooms working, and only those when squads are switched off", () => {
    for (const room of [test, `${test}-ci`, `${test}-profile`]) {
      expect(liveRoom(live, room)).toBe(true);
      expect(roomAllowed({ ...live, COOP_SQUADS: "off" }, room, site, "bellummagnum.com")).toBe(true);
    }
    expect(roomAllowed({ ...live, COOP_SQUADS: " Off " }, "sq-abcdefghijkm", site, "bellummagnum.com")).toBe(false);
    expect(roomAllowed({ ...live, COOP_SQUADS: "on" }, "sq-abcdefghijkm", site, "bellummagnum.com")).toBe(true);
    expect(liveRoom({ ...live, COOP_TEST_ROOM: "short" }, "short")).toBe(false);
  });

  it("serves any room to the local dev servers", () => {
    expect(roomAllowed({}, "fort-test", "http://127.0.0.1:5173", "127.0.0.1")).toBe(true);
    expect(roomAllowed({}, "fort-test", "https://bellummagnum.com", "127.0.0.1")).toBe(false);
    expect(roomAllowed({}, "fort-test", "http://127.0.0.1:5173", "bellummagnum.com")).toBe(false);
  });
});
