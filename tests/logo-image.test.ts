import { describe, expect, it } from "vitest";
import { logoResponse } from "@/lib/logo-image";
import { GET } from "@/app/logo.jpg/route";

// The logo JPEG is served from base64 in code (binary files can't
// be pushed through the text-only deploy tooling). Guard that the
// route returns a real JPEG so /logo.jpg references (landing,
// scanner, OG metadata) keep working.
describe("logo route", () => {
  it("returns 200 image/jpeg with JPEG magic bytes", async () => {
    const res = GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("image/jpeg");
    expect(res.headers.get("cache-control")).toContain("immutable");
    const bytes = new Uint8Array(await res.arrayBuffer());
    // JPEG magic bytes (SOI + first marker)
    expect([...bytes.slice(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    // Reasonable size: real photo-weight asset, not a stub
    expect(bytes.length).toBeGreaterThan(50_000);
    expect(bytes.length).toBeLessThan(500_000);
    expect(Number(res.headers.get("content-length"))).toBe(bytes.length);
  });

  it("logoResponse matches the route response", async () => {
    const a = new Uint8Array(await logoResponse().arrayBuffer());
    const b = new Uint8Array(await GET().arrayBuffer());
    expect(a.length).toBe(b.length);
  });
});
