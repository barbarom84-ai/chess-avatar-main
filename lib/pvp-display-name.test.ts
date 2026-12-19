import { describe, expect, it } from "vitest";
import { guestDisplayName } from "@/lib/pvp-display-name";

describe("guestDisplayName", () => {
  it("builds a deterministic guest label from a UUID", () => {
    expect(guestDisplayName("3F8a2c10-1111-2222-3333-444444444444")).toBe("guest3f8a2c");
    expect(guestDisplayName("3f8a2c10-1111-2222-3333-444444444444")).toBe("guest3f8a2c");
  });

  it("ignores hyphens and non-alphanumeric characters", () => {
    expect(guestDisplayName("---ab-cd-ef-99")).toBe("guestabcdef");
  });

  it("handles short or empty ids gracefully", () => {
    expect(guestDisplayName("a1b")).toBe("guesta1b");
    expect(guestDisplayName("")).toBe("guest");
    expect(guestDisplayName("---")).toBe("guest");
  });
});
