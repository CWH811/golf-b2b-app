import { describe, expect, it } from "vitest";
import { makeIcon } from "@/lib/icon-image";

// Icons are generated at runtime (binary PNGs can't be pushed
// through the text-only deploy tooling). Guard that each variant
// renders a real PNG response.
describe("makeIcon", () => {
  it.each([
    [192, false],
    [512, false],
    [512, true],
    [180, false],
  ])("renders a %ipx icon (maskable=%s) as PNG", async (size, maskable) => {
    const res = makeIcon(size, maskable);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("image/png");
    const bytes = new Uint8Array(await res.arrayBuffer());
    // PNG magic bytes
    expect([...bytes.slice(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
    expect(bytes.length).toBeGreaterThan(1000);
  });
});
