import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { isHiddenProduct } from "@shared/hidden-products";
import type { CompareConversationContext } from "@shared/compare";
import { trackCompareEvent } from "@/lib/compareAnalytics";

export const MAX_COMPARE_ITEMS = 3;
const STORAGE_KEY = "pf_compare_v1";

export interface CompareSelection {
  productId: string;
  variantId?: string;
}

export type ChatContinuationHandler = (question: string, productIds: string[]) => void;

interface CompareContextValue {
  items: CompareSelection[];
  productIds: string[];
  isOpen: boolean;
  conversationContext: CompareConversationContext;
  isSelected: (productId: string) => boolean;
  addProduct: (productId: string, variantId?: string) => boolean;
  removeProduct: (productId: string) => void;
  toggleProduct: (productId: string, variantId?: string) => boolean;
  setVariant: (productId: string, variantId: string) => void;
  setSelection: (selections: CompareSelection[]) => void;
  clear: () => void;
  openCompare: (source?: string) => void;
  closeCompare: () => void;
  setConversationContext: (ctx: Partial<CompareConversationContext>) => void;
  registerChatContinuation: (handler: ChatContinuationHandler | null) => void;
  continueInChat: (question: string, productIds: string[]) => boolean;
}

const CompareContext = createContext<CompareContextValue | undefined>(undefined);

function loadInitial(): CompareSelection[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const clean: CompareSelection[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry.productId !== "string") continue;
      const id = entry.productId.trim().toLowerCase();
      if (!id || seen.has(id) || isHiddenProduct({ id })) continue;
      seen.add(id);
      clean.push({
        productId: id,
        variantId: typeof entry.variantId === "string" ? entry.variantId : undefined,
      });
      if (clean.length >= MAX_COMPARE_ITEMS) break;
    }
    return clean;
  } catch {
    return [];
  }
}

export function CompareProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CompareSelection[]>(loadInitial);
  const [isOpen, setIsOpen] = useState(false);
  // In-memory only: NEVER persisted to localStorage or sent to analytics.
  const [conversationContext, setConversationContextState] = useState<CompareConversationContext>({});
  const chatHandlerRef = useRef<ChatContinuationHandler | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage quota / private mode failures
    }
  }, [items]);

  const isSelected = useCallback(
    (productId: string) => items.some(i => i.productId === productId),
    [items]
  );

  const addProduct = useCallback((productId: string, variantId?: string): boolean => {
    const id = productId.trim().toLowerCase();
    if (!id || isHiddenProduct({ id })) return false;
    let added = false;
    setItems(prev => {
      if (prev.some(i => i.productId === id)) {
        added = true;
        return prev;
      }
      if (prev.length >= MAX_COMPARE_ITEMS) return prev;
      added = true;
      const next = [...prev, { productId: id, variantId }];
      trackCompareEvent({
        name: "compare_add",
        product_id: id,
        selection_count: next.length,
      });
      return next;
    });
    return added;
  }, []);

  const removeProduct = useCallback((productId: string) => {
    setItems(prev => prev.filter(i => i.productId !== productId));
  }, []);

  const toggleProduct = useCallback(
    (productId: string, variantId?: string): boolean => {
      const id = productId.trim().toLowerCase();
      if (!id || isHiddenProduct({ id })) return false;
      if (items.some(i => i.productId === id)) {
        removeProduct(id);
        return false;
      }
      return addProduct(id, variantId);
    },
    [items, addProduct, removeProduct]
  );

  const setVariant = useCallback((productId: string, variantId: string) => {
    setItems(prev =>
      prev.map(i => (i.productId === productId ? { ...i, variantId } : i))
    );
  }, []);

  const setSelection = useCallback((selections: CompareSelection[]) => {
    const seen = new Set<string>();
    const clean: CompareSelection[] = [];
    for (const s of selections) {
      const id = s.productId.trim().toLowerCase();
      if (!id || seen.has(id) || isHiddenProduct({ id })) continue;
      seen.add(id);
      clean.push({ productId: id, variantId: s.variantId });
      if (clean.length >= MAX_COMPARE_ITEMS) break;
    }
    setItems(clean);
  }, []);

  const clear = useCallback(() => setItems([]), []);

  const openCompare = useCallback(
    (source = "manual") => {
      setIsOpen(true);
      trackCompareEvent({
        name: "compare_open",
        product_ids: items.map(i => i.productId),
        selection_count: items.length,
        source,
      });
    },
    [items]
  );

  const closeCompare = useCallback(() => setIsOpen(false), []);

  const setConversationContext = useCallback((patch: Partial<CompareConversationContext>) => {
    setConversationContextState(prev => ({ ...prev, ...patch }));
  }, []);

  const registerChatContinuation = useCallback((handler: ChatContinuationHandler | null) => {
    chatHandlerRef.current = handler;
  }, []);

  const continueInChat = useCallback((question: string, productIds: string[]): boolean => {
    const handler = chatHandlerRef.current;
    if (!handler) return false;
    setIsOpen(false);
    handler(question, productIds);
    return true;
  }, []);

  return (
    <CompareContext.Provider
      value={{
        items,
        productIds: items.map(i => i.productId),
        isOpen,
        conversationContext,
        isSelected,
        addProduct,
        removeProduct,
        toggleProduct,
        setVariant,
        setSelection,
        clear,
        openCompare,
        closeCompare,
        setConversationContext,
        registerChatContinuation,
        continueInChat,
      }}
    >
      {children}
    </CompareContext.Provider>
  );
}

export function useCompare(): CompareContextValue {
  const ctx = useContext(CompareContext);
  if (!ctx) throw new Error("useCompare must be used within a CompareProvider");
  return ctx;
}
