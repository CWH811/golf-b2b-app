import { productImages } from "@/lib/product-images";

// Serves catalog product photos at /products/<file>.jpg.
// Images are embedded as base64 in lib/product-images because the
// GitHub connector push route is UTF-8 text only (binary cannot be
// pushed); same pattern as lib/logo-image. URLs match the
// image_url values written by the 2026-12-27 photos SQL.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string }> },
) {
  const { file } = await params;
  const data = productImages[file];
  if (!data) {
    return new Response("Not found", { status: 404 });
  }
  return new Response(Buffer.from(data, "base64"), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
