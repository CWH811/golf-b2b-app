"use client";

import { useEffect } from "react";
import { useCartStore } from "@/lib/store";

// Rehydrates the persisted cart from localStorage after mount.
// The store uses skipHydration so SSR and the first client render
// agree (empty cart); this fills it in immediately after.
export function CartHydration() {
  useEffect(() => {
    void useCartStore.persist.rehydrate();
  }, []);

  return null;
}
