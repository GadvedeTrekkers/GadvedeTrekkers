import fs from "fs";
import path from "path";
import { describe, expect, it, vi } from "vitest";

vi.mock("../config/supabaseAdminClient.js", () => ({ default: {} }));
vi.mock("../config/supabasePublicClient.js", () => ({ default: {} }));

const {
  decodeProductImage,
  dropInlineImagesFromRawItem,
  productImagePath,
  replaceInlineImagesWithStorageUrls,
  uploadProductImage,
} = await import("../utils/productImageStorage.js");
const { productRowFromItem, productItemFromRow } = await import("../utils/productMapper.js");

const PHOTO_DIR = "/workspace/gadvede-brd/alibag-beach-camping";
const photos = Array.from({ length: 10 }, (_, i) =>
  fs.readFileSync(path.join(PHOTO_DIR, `alibag-beach-camping-${String(i + 1).padStart(2, "0")}.jpg`))
);
const dataUrls = photos.map((buf) => `data:image/jpeg;base64,${buf.toString("base64")}`);

const PUBLIC = "https://example.supabase.co/storage/v1/object/public/site-images";

/** In-memory Storage fake. */
function fakeStorage({ failOn = null } = {}) {
  const objects = new Map();
  const uploads = [];
  return {
    objects,
    uploads,
    storage: {
      from: (bucket) => ({
        upload: async (p, buffer, opts) => {
          uploads.push({ bucket, path: p, bytes: buffer.length, opts });
          if (failOn && failOn(p)) return { error: { message: "storage unavailable", statusCode: 500 } };
          if (objects.has(`${bucket}/${p}`)) return { error: { message: "The resource already exists", statusCode: "409" } };
          objects.set(`${bucket}/${p}`, buffer);
          return { data: { path: p }, error: null };
        },
        getPublicUrl: (p) => ({ data: { publicUrl: `${PUBLIC}/${p}` } }),
      }),
    },
  };
}

describe("decodeProductImage", () => {
  it("accepts the real Alibag JPEGs", () => {
    for (const url of dataUrls) {
      const decoded = decodeProductImage(url);
      expect(decoded.error).toBeUndefined();
      expect(decoded.ext).toBe("jpg");
    }
  });
  it("rejects non-images and svg", () => {
    expect(decodeProductImage("data:image/svg+xml;base64,PHN2Zz4=").error).toMatch(/not a supported image/);
    expect(decodeProductImage("https://example.com/a.jpg").error).toBeTruthy();
    expect(decodeProductImage("data:image/jpeg;base64,AAAA").error).toMatch(/could not be read/);
  });
});

describe("uploadProductImage", () => {
  it("stores under products/<slug>/ with a content hash and returns the public URL", async () => {
    const store = fakeStorage();
    const decoded = decodeProductImage(dataUrls[0]);
    const result = await uploadProductImage(store, { slug: "Alibag Beach Camping", ...decoded });
    expect(result.url).toMatch(/^https:\/\/example\.supabase\.co\/storage\/v1\/object\/public\/site-images\/products\/alibag-beach-camping\/[0-9a-f]{16}\.jpg$/);
    expect(store.uploads[0].bucket).toBe("site-images");
    expect(store.uploads[0].opts.upsert).toBe(false);
  });
  it("re-uploading the same photo reuses the object (already exists is not an error)", async () => {
    const store = fakeStorage();
    const decoded = decodeProductImage(dataUrls[1]);
    const a = await uploadProductImage(store, { slug: "x", ...decoded });
    const b = await uploadProductImage(store, { slug: "x", ...decoded });
    expect(b.error).toBeUndefined();
    expect(b.url).toBe(a.url);
    expect(store.objects.size).toBe(1);
  });
  it("reports a storage failure", async () => {
    const store = fakeStorage({ failOn: () => true });
    const result = await uploadProductImage(store, { slug: "x", ...decodeProductImage(dataUrls[2]) });
    expect(result.error).toMatch(/rejected the upload/);
  });
  it("path never contains unsafe characters", () => {
    expect(productImagePath("../../etc/passwd", Buffer.from("a"), "jpg")).toMatch(/^products\/etc-passwd\/[0-9a-f]{16}\.jpg$/);
  });
});

describe("replaceInlineImagesWithStorageUrls (server-side guard on upsert)", () => {
  it("moves all 10 inline gallery photos to Storage and keeps URLs only", async () => {
    const store = fakeStorage();
    const item = {
      slug: "alibag-beach-camping",
      name: "New Year Special Alibag Beach Camping",
      image: dataUrls[0],
      imageGallery: JSON.stringify(dataUrls),
    };
    const { item: next, uploaded, failures } = await replaceInlineImagesWithStorageUrls(store, item);
    expect(failures).toEqual([]);
    expect(uploaded).toBe(10);
    const gallery = JSON.parse(next.imageGallery);
    expect(gallery).toHaveLength(10);
    gallery.forEach((url) => expect(url).toMatch(/\/site-images\/products\/alibag-beach-camping\//));
    expect(next.image).toBe(gallery[0]);
    expect(JSON.stringify(next)).not.toContain("data:image");
    // original item untouched
    expect(item.imageGallery).toContain("data:image");
  });

  it("leaves https URLs alone and does not upload them", async () => {
    const store = fakeStorage();
    const urls = ["https://cdn.example.com/a.jpg", `${PUBLIC}/alibaug-camping/01.jpg`];
    const { item: next, uploaded } = await replaceInlineImagesWithStorageUrls(store, { imageGallery: JSON.stringify(urls) });
    expect(uploaded).toBe(0);
    expect(JSON.parse(next.imageGallery)).toEqual(urls);
  });

  it("reports which gallery position failed", async () => {
    const store = fakeStorage({ failOn: (p) => p.includes(productImagePath("alibag", decodeProductImage(dataUrls[2]).buffer, "jpg").split("/").pop()) });
    const { failures } = await replaceInlineImagesWithStorageUrls(store, {
      slug: "alibag",
      imageGallery: JSON.stringify([dataUrls[0], dataUrls[1], dataUrls[2]]),
    });
    expect(failures.map((f) => f.index)).toEqual([3]);
  });

  it("the saved DB row (gallery, media, extra_content.rawItem) contains no base64", async () => {
    const store = fakeStorage();
    const item = {
      slug: "alibag-beach-camping",
      name: "New Year Special Alibag Beach Camping",
      image: dataUrls[0],
      imageGallery: JSON.stringify(dataUrls),
      media: dataUrls.map((url) => ({ url, kind: "image" })),
    };
    const { item: converted } = await replaceInlineImagesWithStorageUrls(store, item);
    const row = productRowFromItem("gt_camping", converted);
    row.extra_content = { ...row.extra_content, rawItem: dropInlineImagesFromRawItem(row.extra_content.rawItem, row.gallery) };
    expect(JSON.stringify(row)).not.toContain("data:image");
    expect(row.gallery).toHaveLength(10);
    // reading it back gives the admin form the 10 Storage URLs
    const back = productItemFromRow({ ...row, id: "id-1", is_active: true });
    expect(JSON.parse(back.imageGallery)).toHaveLength(10);
    expect(back.imageGallery).not.toContain("data:image");
  });
});
