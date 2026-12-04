import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  commitAdminChange,
  friendlyStorageErrorMessage,
  isQuotaExceededError,
  QUOTA_ERROR_TOAST,
  safeSetJson,
  stripDataImageMedia,
} from "./safeStorage.js";
import { getAdminItems, saveAdminItems } from "../data/adminStorage.js";

function quotaError(message = "The quota has been exceeded.") {
  const error = new Error(message);
  error.name = "QuotaExceededError";
  error.code = 22;
  return error;
}

function installMemoryStorage() {
  const store = new Map();
  const storage = {
    getItem: vi.fn((key) => (store.has(key) ? store.get(key) : null)),
    setItem: vi.fn((key, value) => {
      store.set(String(key), String(value));
    }),
    removeItem: vi.fn((key) => {
      store.delete(key);
    }),
    clear: vi.fn(() => {
      store.clear();
    }),
    key: vi.fn((index) => Array.from(store.keys())[index] ?? null),
    get length() {
      return store.size;
    },
    _store: store,
  };
  globalThis.localStorage = storage;
  globalThis.sessionStorage = storage;
  return storage;
}

describe("isQuotaExceededError", () => {
  it("detects the browser QuotaExceededError that Tours Update surfaces as a red toast", () => {
    expect(isQuotaExceededError(quotaError())).toBe(true);
    expect(isQuotaExceededError(quotaError("The quota has been exceeded."))).toBe(true);
    const firefox = new Error("persist failed");
    firefox.name = "NS_ERROR_DOM_QUOTA_REACHED";
    firefox.code = 1014;
    expect(isQuotaExceededError(firefox)).toBe(true);
    expect(isQuotaExceededError(new Error("Network Error"))).toBe(false);
  });
});

describe("friendlyStorageErrorMessage", () => {
  it("does not surface the raw quota message", () => {
    expect(friendlyStorageErrorMessage(quotaError())).toBe(QUOTA_ERROR_TOAST);
    expect(friendlyStorageErrorMessage(quotaError())).not.toMatch(/quota has been exceeded/i);
  });

  it("keeps a non-quota error message", () => {
    expect(friendlyStorageErrorMessage(new Error("Backend sync failed"))).toBe("Backend sync failed");
  });
});

describe("stripDataImageMedia", () => {
  it("clears data URL fields and nested imageGallery JSON strings", () => {
    const stripped = stripDataImageMedia({
      name: "Harishchandragad",
      image: "data:image/jpeg;base64,AAAA",
      imageGallery: JSON.stringify([
        "data:image/png;base64,BBBB",
        "https://cdn.example/tour.jpg",
      ]),
      media: [{ url: "data:image/webp;base64,CCCC" }],
    });
    expect(stripped.name).toBe("Harishchandragad");
    expect(stripped.image).toBe("");
    expect(JSON.parse(stripped.imageGallery)).toEqual(["", "https://cdn.example/tour.jpg"]);
    expect(stripped.media[0].url).toBe("");
  });
});

describe("safeSetJson", () => {
  beforeEach(() => {
    installMemoryStorage();
  });

  it("writes JSON on the first attempt", () => {
    const result = safeSetJson(localStorage, "gt_tours", [{ id: "1", name: "Vasota" }]);
    expect(result).toMatchObject({ ok: true, stripped: false });
    expect(JSON.parse(localStorage.getItem("gt_tours"))).toEqual([{ id: "1", name: "Vasota" }]);
  });

  it("retries once with data:image media stripped after a quota error", () => {
    const payload = {
      id: "1",
      name: "Kalsubai",
      image: "data:image/jpeg;base64,QQQQ",
    };
    localStorage.setItem.mockImplementation((key, value) => {
      if (String(value).includes("data:image")) {
        throw quotaError();
      }
      localStorage._store.set(String(key), String(value));
    });

    const result = safeSetJson(localStorage, "gt_tours", [payload]);
    expect(result).toMatchObject({ ok: true, stripped: true, quotaExceeded: true });
    expect(localStorage.setItem).toHaveBeenCalledTimes(2);
    expect(JSON.parse(localStorage.getItem("gt_tours"))).toEqual([{ id: "1", name: "Kalsubai", image: "" }]);
  });

  it("does not throw when both attempts exceed quota", () => {
    localStorage.setItem.mockImplementation(() => {
      throw quotaError();
    });
    const result = safeSetJson(localStorage, "gt_tours", [{ image: "data:image/png;base64,AAA" }]);
    expect(result.ok).toBe(false);
    expect(result.quotaExceeded).toBe(true);
  });
});

describe("saveAdminItems", () => {
  beforeEach(() => {
    installMemoryStorage();
  });

  it("never throws QuotaExceededError and still allows a later get of skipped cache", () => {
    localStorage.setItem.mockImplementation(() => {
      throw quotaError();
    });
    expect(() => saveAdminItems("gt_tours", [{ id: "1", image: "data:image/png;base64,AAA" }])).not.toThrow();
    const result = saveAdminItems("gt_tours", [{ id: "1", image: "data:image/png;base64,AAA" }]);
    expect(result.ok).toBe(false);
    expect(getAdminItems("gt_tours")).toEqual([]);
  });
});

describe("commitAdminChange", () => {
  beforeEach(() => {
    installMemoryStorage();
  });

  it("saves to the API before writing the cache", async () => {
    const order = [];
    const save = vi.fn(async (item) => {
      order.push("save");
      return item;
    });
    const persist = vi.fn(() => {
      order.push("persist");
      return { ok: true };
    });

    await commitAdminChange({
      save,
      persist,
      itemToSave: { id: "1", name: "Vasota" },
      nextItems: [{ id: "1", name: "Vasota" }],
    });

    expect(order).toEqual(["save", "persist"]);
  });

  it("still runs save when setItem throws QuotaExceededError", async () => {
    localStorage.setItem.mockImplementation(() => {
      throw quotaError();
    });

    const itemToSave = { id: "temp", name: "Harishchandragad", image: "data:image/jpeg;base64,AAAA" };
    const existing = [{ id: "other", name: "Kalsubai" }];
    const save = vi.fn(async (item) => ({ ...item, id: "remote-1" }));

    const result = await commitAdminChange({
      save,
      persist: (items) => saveAdminItems("gt_tours", items),
      itemToSave,
      nextItems: (remote) => [...existing, remote || itemToSave],
    });

    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(itemToSave);
    expect(result.item).toEqual({ ...itemToSave, id: "remote-1" });
    expect(result.cacheWrite.ok).toBe(false);
    expect(result.cacheWrite.quotaExceeded).toBe(true);
  });

  it("does not write the cache when the API save fails", async () => {
    const persist = vi.fn();
    const save = vi.fn(async () => {
      throw new Error("backend down");
    });

    await expect(
      commitAdminChange({
        save,
        persist,
        itemToSave: { id: "1" },
        nextItems: [{ id: "1" }],
      })
    ).rejects.toThrow("backend down");

    expect(persist).not.toHaveBeenCalled();
  });
});
