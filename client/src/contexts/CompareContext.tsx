import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { isHiddenProduct } from "@shared/hidden-products";
import { sanitizeCompareIds } from "@shared/compare";
import { trackCompareEvent } from "@/lib/compareAnalytics";

const STORAGE_KEY = "pf-compare-selection-v1";
export const MAX_COMPARE_ITEMS = 3;

export interface CompareSelectionItem {
  productId: string;
  variantId?: string;
}

interface CompareContextValue {
  items: CompareSelectionItem[];
  productIds: string[];
  isOpen: boolean;
  addProduct: (productId: string, variantId?: string) => void;
  removeProduct: (productId: string) => void;
  toggleProduct: (productId: string, variantId?: string) => void;
  setVariant: (productId: string, variantId: string) => void;
  setSelection: (items: CompareSelectionItem[]) => void;
  clear: () => void;
  openCompare: (source?: string) => void;
  closeCompare: () => void;
  isSelected: (productId: string) => boolean;
}

const CompareContext = createContext<CompareContextValue | undefined>(undefined);

function loadStoredSelection(): CompareSelectionItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const validIds = sanitizeCompareIds(
      parsed.map((item: unknown) =>
        item && typeof item === "object" ? (item as { productId?: unknown }).productId : item
      )
    );
    const variantById = new Map<string, string>();
    for (const item of parsed) {
      if (
        item &&
        typeof item === "object" &&
        typeof (item as { productId?: unknown }).productId === "string" &&
        typeof (item as { variantId?: unknown }).variantId === "string"
      ) {
        variantById.set(
          (item as { productId: string }).productId.toLowerCase(),
          (item as { variantId: string }).variantId
        );
      }
    }
    return validIds.map(id => ({
      productId: id,
      ...(variantById.has(id) ? { variantId: variantById.get(id) } : {}),
    }));
  } catch {
    return [];
  }
}

export function CompareProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CompareSelectionItem[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    setItems(loadStoredSelection());
    setIsLoaded(true);
  }, []);

  useEffect(() => {
    if (!isLoaded || typeof window === "undefined") return;
    try {
      if (items.length === 0) {
        window.localStorage.removeItem(STORAGE_KEY);
      } else {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
      }
    } catch {
      // Ignore storage quota / private-mode errors.
    }
  }, [items, isLoaded]);

  const addProduct = useCallback((productId: string, variantId?: string) => {
    const cleanId = productId.trim().toLowerCase();
    if (!/^[a-z0-9-]{1,80}$/.test(cleanId) || isHiddenProduct({ id: cleanId })) return;
    setItems(prev => {
      const exists = prev.find(i => i.productId === cleanId);
      if (exists) {
        if (variantId && exists.variantId !== variantId) {
          return prev.map(i => (i.productId === cleanId ? { ...i, variantId } : i));
        }
        return prev;
      }
      if (prev.length >= MAX_COMPARE_ITEMS) return prev;
      const next = [...prev, { productId: cleanId, ...(variantId ? { variantId } : {}) }];
      trackCompareEvent({
        name: "compare_add",
        product_id: cleanId,
        selection_count: next.length,
      });
      return next;
    });
  }, []);

  const removeProduct = useCallback((productId: string) => {
    const cleanId = productId.trim().toLowerCase();
    setItems(prev => prev.filter(i => i.productId !== cleanId));
  }, []);

  const toggleProduct = useCallback((productId: string, variantId?: string) => {
    const cleanId = productId.trim().toLowerCase();
    if (!/^[a-z0-9-]{1,80}$/.test(cleanId) || isHiddenProduct({ id: cleanId })) return;
    setItems(prev => {
      if (prev.some(i => i.productId === cleanId)) {
        return prev.filter(i => i.productId !== cleanId);
      }
      if (prev.length >= MAX_COMPARE_ITEMS) return prev;
      const next = [...prev, { productId: cleanId, ...(variantId ? { variantId } : {}) }];
      trackCompareEvent({
        name: "compare_add",
        product_id: cleanId,
        selection_count: next.length,
      });
      return next;
    });
  }, []);

  const setVariant = useCallback((productId: string, variantId: string) => {
    const cleanId = productId.trim().toLowerCase();
    setItems(prev => prev.map(i => (i.productId === cleanId ? { ...i, variantId } : i)));
  }, []);

  const setSelection = useCallback((nextItems: CompareSelectionItem[]) => {
    const validIds = sanitizeCompareIds(nextItems.map(i => i.productId));
    const variantMap = new Map(nextItems.map(i => [i.productId.toLowerCase(), i.variantId]));
    setItems(
      validIds.map(id => ({
        productId: id,
        ...(variantMap.get(id) ? { variantId: variantMap.get(id) } : {}),
      }))
    );
  }, []);

  const clear = useCallback(() => {
    setItems([]);
  }, []);

  const openCompare = useCallback(
    (source = "tray") => {
      setIsOpen(true);
      const ids = items.map(i => i.productId);
      trackCompareEvent({
        name: "compare_open",
        product_ids: ids,
        selection_count: ids.length,
        source,
      });
    },
    [items]
  );

  const closeCompare = useCallback(() => {
    setIsOpen(false);
  }, []);

  const isSelected = useCallback(
    (productId: string) => items.some(i => i.productId === productId.trim().toLowerCase()),
    [items]
  );

  const productIds = useMemo(() => items.map(i => i.productId), [items]);

  const value = useMemo<CompareContextValue>(
    () => ({
      items,
      productIds,
      isOpen,
      addProduct,
      removeProduct,
      toggleProduct,
      setVariant,
      setSelection,
      clear,
      openCompare,
      closeCompare,
      isSelected,
    }),
    [
      items,
      productIds,
      isOpen,
      addProduct,
      removeProduct,
      toggleProduct,
      setVariant,
      setSelection,
      clear,
      openCompare,
      closeCompare,
      isSelected,
    ]
  );

  return <CompareContext.Provider value={value}>{children}</CompareContext.Provider>;
}

export function useCompare(): CompareContextValue {
  const ctx = useContext(CompareContext);
  if (!ctx) throw new Error("useCompare must be used within CompareProvider");
  return ctx;
}
