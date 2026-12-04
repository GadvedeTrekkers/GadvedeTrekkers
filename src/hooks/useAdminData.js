import { useEffect, useState } from "react";
import { saveAdminItems } from "../data/adminStorage";
import { productService } from "../services/product.service";
import { commitAdminChange } from "../utils/safeStorage";

function showSyncFailure(action, err) {
  const message = err?.message || "Backend sync failed";
  window.alert(`${action} could not be synced to the backend.\n\n${message}\n\nThe local change has been reverted so all devices stay consistent.`);
}

function guardUnhandled(promise) {
  // Fire-and-forget callers (Add New, blog forms) should not trigger
  // an unhandledrejection after we also surface the failure ourselves.
  void promise.catch(() => {});
  return promise;
}

export function useAdminData(key, seedData = []) {
  const [data, setData] = useState(() => {
    if (seedData.length === 0) return productService.getLocal(key);
    const stored = productService.getLocal(key);
    if (stored.length === 0) return productService.seedIfEmpty(key, seedData);
    return productService.hydrate(key, seedData);
  });

  useEffect(() => {
    let cancelled = false;

    productService.adminList(key)
      .then((remoteItems) => {
        if (cancelled || !Array.isArray(remoteItems)) return;
        setData(remoteItems);
      })
      .catch((err) => console.warn("useAdminData: remote fetch failed -", err.message));

    return () => {
      cancelled = true;
    };
  }, [key]);

  const persist = (next) => {
    setData(next);
    return saveAdminItems(key, next);
  };

  const add = (item, { notify = true } = {}) => {
    const previous = data;
    const created = { ...item, active: true, id: Date.now().toString() };
    const optimistic = [...previous, created];
    setData(optimistic);

    const promise = commitAdminChange({
      save: (payload) => productService.save(key, payload),
      persist: (items) => saveAdminItems(key, items),
      itemToSave: created,
      nextItems: (remote) => optimistic.map((entry) => (entry.id === created.id ? (remote || created) : entry)),
    })
      .then((result) => {
        setData(result.items);
        return result;
      })
      .catch((err) => {
        console.warn("useAdminData.add: backend sync failed -", err.message);
        persist(previous);
        if (notify) showSyncFailure("This new item", err);
        throw err;
      });

    return guardUnhandled(promise);
  };

  const update = (id, item, { notify = true } = {}) => {
    const previous = data;
    const updated = { ...item, id };
    const optimistic = previous.map((entry) => (entry.id === id ? updated : entry));
    setData(optimistic);

    const promise = commitAdminChange({
      save: (payload) => productService.save(key, payload),
      persist: (items) => saveAdminItems(key, items),
      itemToSave: updated,
      nextItems: (remote) => optimistic.map((entry) => (entry.id === id ? (remote || updated) : entry)),
    })
      .then((result) => {
        setData(result.items);
        return result;
      })
      .catch((err) => {
        console.warn("useAdminData.update: backend sync failed -", err.message);
        persist(previous);
        if (notify) showSyncFailure("This update", err);
        throw err;
      });

    return guardUnhandled(promise);
  };

  const remove = (id, { notify = true } = {}) => {
    const previous = data;
    const target = previous.find((entry) => entry.id === id);
    const next = previous.filter((entry) => entry.id !== id);
    setData(next);

    const promise = productService
      .remove(key, target)
      .then((remote) => {
        const cacheWrite = saveAdminItems(key, next);
        return { item: remote, cacheWrite, items: next };
      })
      .catch((err) => {
        console.warn("useAdminData.remove: backend sync failed -", err.message);
        persist(previous);
        if (notify) showSyncFailure("This delete", err);
        throw err;
      });

    return guardUnhandled(promise);
  };

  const toggleActive = (id, { notify = true } = {}) => {
    const previous = data;
    const item = previous.find((entry) => entry.id === id);

    if (!item) {
      console.error("useAdminData.toggleActive: Item not found with id", id);
      return Promise.resolve(null);
    }

    const updated = { ...item, active: !item.active };
    const optimistic = previous.map((entry) => (entry.id === id ? updated : entry));
    setData(optimistic);
    console.log("useAdminData.toggleActive: Toggling status for", item.name || item.title, "to", updated.active);

    const promise = commitAdminChange({
      save: (payload) => productService.save(key, payload),
      persist: (items) => saveAdminItems(key, items),
      itemToSave: updated,
      nextItems: (remote) => optimistic.map((entry) => (entry.id === id ? (remote || updated) : entry)),
    })
      .then((result) => {
        setData(result.items);
        console.log("useAdminData.toggleActive: Successfully synced status change");
        return result;
      })
      .catch((err) => {
        console.error("useAdminData.toggleActive: backend sync failed -", err.message);
        persist(previous);
        if (notify) showSyncFailure("This status change", err);
        throw err;
      });

    return guardUnhandled(promise);
  };

  return { data, add, update, remove, toggleActive };
}
