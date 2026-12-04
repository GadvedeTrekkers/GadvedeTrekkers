import { beforeEach, describe, expect, it, vi } from "vitest";

const apiRequest = vi.fn();
vi.mock("../../../../src/api/backendClient", () => ({ apiRequest: (...args) => apiRequest(...args) }));

const {
  galleryUploadFailureMessages,
  isInlineImage,
  parseGalleryValue,
  uploadGalleryImage,
  uploadInlineGalleryImages,
} = await import("../../../../src/services/productImageUpload.js");

const DATA = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD";
const URL_A = "https://fake.supabase.co/storage/v1/object/public/site-images/products/alibag-beach-camping/a.jpg";
const URL_B = "https://fake.supabase.co/storage/v1/object/public/site-images/products/alibag-beach-camping/b.jpg";

beforeEach(() => apiRequest.mockReset());

describe("productImageUpload", () => {
  it("uploads one photo through the admin endpoint and returns the https URL", async () => {
    apiRequest.mockResolvedValue({ url: URL_A });
    const url = await uploadGalleryImage(DATA, { slug: "Alibag Beach Camping", storageKey: "gt_camping" });
    expect(url).toBe(URL_A);
    expect(apiRequest).toHaveBeenCalledWith("/api/products/admin/image", expect.objectContaining({
      method: "POST",
      admin: true,
      body: { dataUrl: DATA, slug: "alibag-beach-camping", storageKey: "gt_camping" },
    }));
  });

  it("throws when the server does not return a public link", async () => {
    apiRequest.mockResolvedValue({ url: DATA });
    await expect(uploadGalleryImage(DATA)).rejects.toThrow(/did not return a public link/);
  });

  it("moves only inline photos, keeps https URLs in place, uploads duplicates once", async () => {
    apiRequest.mockResolvedValueOnce({ url: URL_A }).mockResolvedValueOnce({ url: URL_B });
    const result = await uploadInlineGalleryImages([DATA, URL_B, `${DATA}2`, DATA], { slug: "alibag-beach-camping" });
    expect(result.failures).toEqual([]);
    expect(result.images).toEqual([URL_A, URL_B, URL_B, URL_A]);
    expect(apiRequest).toHaveBeenCalledTimes(2);
  });

  it("reports the gallery position of a failed upload and keeps the others", async () => {
    apiRequest
      .mockResolvedValueOnce({ url: URL_A })
      .mockRejectedValueOnce(new Error("Photo storage rejected the upload"));
    const result = await uploadInlineGalleryImages([DATA, `${DATA}9`]);
    expect(result.failures).toEqual([{ index: 2, message: "Photo storage rejected the upload" }]);
    expect(result.images[0]).toBe(URL_A);
    const messages = galleryUploadFailureMessages(result.failures);
    expect(messages[0]).toMatch(/^Image 2 could not be uploaded to photo storage/);
  });

  it("helpers", () => {
    expect(isInlineImage(DATA)).toBe(true);
    expect(isInlineImage(URL_A)).toBe(false);
    expect(parseGalleryValue(JSON.stringify([URL_A]))).toEqual([URL_A]);
    expect(parseGalleryValue([URL_A])).toEqual([URL_A]);
    expect(parseGalleryValue("not json")).toEqual([]);
  });
});
