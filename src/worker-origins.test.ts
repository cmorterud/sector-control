import { describe, expect, it } from "vitest";
import { originAllowed, requestOrigin } from "../worker/origins";

const list = "https://bellummagnum.com,https://codymorterud.com";
const get = (headers: Record<string, string>) => new Request("https://bellummagnum.com/coop/room-ci/setup", { headers });

describe("Worker origin checks", () => {
  it("accepts any listed origin and nothing else", () => {
    expect(originAllowed(list, "https://bellummagnum.com")).toBe(true);
    expect(originAllowed(list, "https://codymorterud.com")).toBe(true);
    expect(originAllowed(list, "https://example.com")).toBe(false);
    expect(originAllowed(list, null)).toBe(false);
  });

  it("reads a same-origin GET without an Origin header as the Worker's own origin", () => {
    expect(requestOrigin(get({ "Sec-Fetch-Site": "same-origin" }))).toBe("https://bellummagnum.com");
    expect(requestOrigin(get({ Origin: "https://example.com", "Sec-Fetch-Site": "cross-site" }))).toBe("https://example.com");
    // No browser marker: unknown, so refused.
    expect(requestOrigin(get({}))).toBeNull();
    expect(requestOrigin(get({ "Sec-Fetch-Site": "cross-site" }))).toBeNull();
  });
});
