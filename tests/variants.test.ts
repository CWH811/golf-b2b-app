import { describe, expect, it } from "vitest";
import { parseVariant, variantFamily } from "@/lib/variants";

const flag = (sku: string, color: string, price = 15) => ({
  sku, name: `Practice Green Flag - ${color}`,
  supplier: "Standard Golf", category: "Flags", price,
});

describe("parseVariant", () => {
  it("splits known color suffix", () => {
    expect(parseVariant("Practice Green Flag - Red")).toEqual({
      base: "Practice Green Flag", option: "Red",
    });
    expect(parseVariant("Ball Washer - Hunter Green")?.option).toBe("Hunter Green");
  });
  it("rejects non-color suffixes and short bases", () => {
    expect(parseVariant("Club Washer - Replacement Brush")).toBeNull();
    expect(parseVariant("Cup - Red")).toBeNull();
    expect(parseVariant("No suffix here")).toBeNull();
  });
});

describe("variantFamily", () => {
  it("groups same base/supplier/category distinct colors", () => {
    const rows = [flag("1", "Red"), flag("2", "Blue"), flag("3", "Black/White")];
    const fam = variantFamily(rows, rows[0]);
    expect(fam.map((f) => f.option)).toEqual(["Black/White", "Blue", "Red"]);
  });
  it("rejects duplicate option labels (hidden dimension)", () => {
    const rows = [flag("1", "Red"), flag("2", "Red", 20), flag("3", "Blue")];
    expect(variantFamily(rows, rows[0])).toEqual([]);
  });
  it("rejects cross-supplier/category and singletons", () => {
    const other = { ...flag("2", "Blue"), supplier: "Par Aide" };
    expect(variantFamily([flag("1", "Red"), other], flag("1", "Red"))).toEqual([]);
    expect(variantFamily([flag("1", "Red")], flag("1", "Red"))).toEqual([]);
  });
});
