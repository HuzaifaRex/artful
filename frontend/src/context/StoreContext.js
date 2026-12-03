import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from "react";
import { api, cachedGet } from "../lib/api";
import { toast } from "sonner";
import { getBulkUnitPrice } from "../lib/utils";

const StoreContext = createContext(null);
export const useStore = () => useContext(StoreContext);

const CART_KEY = "artful_cart";

export function StoreProvider({ children }) {
  const [cart, setCart] = useState(() => {
    try { return JSON.parse(localStorage.getItem(CART_KEY)) || []; } catch { return []; }
  });
  const [customer, setCustomer] = useState(null);
  const [wishlist, setWishlist] = useState([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [settings, setSettings] = useState({ currency_symbol: "₹", free_shipping_threshold: 999 });

  useEffect(() => {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
  }, [cart]);

  const refreshCustomer = useCallback(async () => {
    const token = localStorage.getItem("artful_token");
    if (!token) { setCustomer(null); setWishlist([]); return; }
    try {
      const { data } = await api.get("/auth/me");
      setCustomer(data);
      setWishlist(data.wishlist || []);
    } catch {
      localStorage.removeItem("artful_token");
      setCustomer(null);
    }
  }, []);

  useEffect(() => {
    refreshCustomer();
    cachedGet("/settings", {}, 60000).then(({ data }) => setSettings(data)).catch(() => {});
  }, [refreshCustomer]);

  const loginSuccess = useCallback((token, cust) => {
    localStorage.setItem("artful_token", token);
    setCustomer(cust);
    setWishlist(cust.wishlist || []);
    setAuthOpen(false);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem("artful_token");
    setCustomer(null);
    setWishlist([]);
    toast.success("Signed out");
  }, []);

  const addToCart = useCallback((product, qty = 1, opts = {}) => {
    const isCustom = product?.product_type === "customizable" || product?.customization?.enabled;
    const hasVariants = product?.variants_enabled !== false && Array.isArray(product?.variants) && product.variants.length > 0;
    const chosenVariant = (product?.variants || []).find(v => v.id === opts.variant_id);
    const available = isCustom ? 999999 : Math.max(0, chosenVariant ? Number(chosenVariant.stock || 0) - Number(chosenVariant.reserved || 0) : Number(product?.stock || 0) - Number(product?.reserved || 0));
    if (hasVariants && (!chosenVariant || chosenVariant.available === false)) { toast.error("Please select an available product option"); return; }
    if (available <= 0) { toast.error("This product is out of stock"); return; }
    setCart((prev) => {
      const isCustom = product?.product_type === "customizable" || product?.customization?.enabled;
      const customKey = (opts.customization || opts.custom_size || opts.artwork?.length) ? JSON.stringify({ customization: opts.customization || null, custom_size: opts.custom_size || null, artwork: opts.artwork || [] }) : "";
      const key = product.id + (opts.variant_id || "") + (opts.gift_wrap ? "gw" : "") + (opts.personalization || "") + (opts.bulk_tier_quantity ? `bulk${opts.bulk_tier_quantity}` : "") + customKey;
      const idx = prev.findIndex((i) => i.key === key);
      if (idx >= 0) {
        const next = [...prev];
        if (next[idx].bulk_locked) return next;
        const nextQty = Math.min(available, next[idx].qty + qty);
        if (nextQty === next[idx].qty && qty > 0) toast.error(`Only ${available} units are available`);
        next[idx] = { ...next[idx], qty: nextQty, available, price: getBulkUnitPrice(next[idx], nextQty) };
        return next;
      }
      const nextQty = Math.min(available, Math.max(1, qty));
      if (nextQty < qty) toast.error(`Only ${available} units are available`);
      const customUnitPrice = isCustom && Number(opts.custom_unit_price) > 0 ? Number(opts.custom_unit_price) : null;
      return [...prev, {
        key, product_id: product.id, name: product.name, slug: product.slug,
        product_type: isCustom ? "customizable" : "standard",
        image: chosenVariant?.image || (chosenVariant?.images || [])[0] || (product.images || [])[0], price: customUnitPrice || (chosenVariant ? getBulkUnitPrice({ ...product, price: Number(chosenVariant.price ?? product.price) }, nextQty) : getBulkUnitPrice(product, nextQty)),
        custom_total: isCustom && opts.custom_total != null ? Number(opts.custom_total) : null,
        base_price: product.price, bulk_order: product.bulk_order || null,
        pack_quantity: Math.max(1, Number(product.pack_quantity || 1)), quantity_unit: product.quantity_unit || "pieces",
        cod_available: product.cod_available !== false, shipping_charge: product.shipping_charge ?? null,
        gift_wrap_enabled: product.gift_wrap_enabled !== false, gift_wrap_price: Number(product.gift_wrap_price ?? 199),
        wrap_price: Number(product.gift_wrap_price ?? 199),
        material_care: Array.isArray(product.material_care) ? product.material_care : [],
        compare_at_price: product.compare_at_price, qty: nextQty, available,
        variant_id: opts.variant_id || null, variant_options: opts.variant_options || chosenVariant?.options || chosenVariant?.attributes || {},
        variant_label: chosenVariant?.label || chosenVariant?.name || null, variant_sku: chosenVariant?.sku || product.sku || null,
        gift_wrap: !!opts.gift_wrap,
        personalization: opts.personalization || null,
        bulk_locked: isCustom ? true : !!opts.bulk_locked,
        bulk_tier_quantity: opts.bulk_tier_quantity || null,
        bulk_tier_price: opts.bulk_tier_price || null,
        customization: opts.customization || null,
        custom_size: opts.custom_size || null,
        customization_config: product.customization || null,
        artwork: opts.artwork || [],
      }];
    });
    setCartOpen(true);
    toast.success("Added to cart", { description: product.name });
  }, []);

  const updateQty = useCallback((key, qty) => {
    setCart((prev) => prev.map((i) => {
      if (i.key !== key) return i;
      if (i.bulk_locked) {
        toast.info("Bulk pack quantity is fixed for this order.");
        return i;
      }
      const available = Number(i.available ?? 0);
      const nextQty = available > 0 ? Math.min(available, Math.max(1, qty)) : Math.max(1, qty);
      if (available > 0 && nextQty < qty) toast.error(`Only ${available} units are available`);
      return { ...i, qty: nextQty, price: getBulkUnitPrice({ price: i.base_price ?? i.price, bulk_order: i.bulk_order }, nextQty) };
    }));
  }, []);

  const removeItem = useCallback((key) => {
    setCart((prev) => prev.filter((i) => i.key !== key));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const updateArtwork = useCallback((key, artwork) => {
    setCart((prev) => prev.map((i) => i.key === key ? { ...i, artwork: artwork || [] } : i));
  }, []);

  const cartCount = cart.reduce((s, i) => s + i.qty, 0);

  const toggleWishlist = useCallback(async (productId) => {
    if (!localStorage.getItem("artful_token")) {
      setAuthOpen(true);
      toast.info("Sign in to save favourites");
      return;
    }
    const inList = wishlist.includes(productId);
    try {
      const { data } = inList
        ? await api.delete(`/wishlist/${productId}`)
        : await api.post(`/wishlist/${productId}`);
      setWishlist(data.wishlist);
      toast.success(inList ? "Removed from wishlist" : "Saved to wishlist");
    } catch {
      toast.error("Could not update wishlist");
    }
  }, [wishlist]);

  // Keep the API payload referentially stable between renders. Checkout effects depend on it.
  const cartPayload = useMemo(() => cart.map((i) => ({
    product_id: i.product_id, variant_id: i.variant_id, variant_options: i.variant_options || {}, qty: i.qty,
    gift_wrap: i.gift_wrap, personalization: i.personalization,
    bulk_tier_quantity: i.bulk_tier_quantity || null,
    customization: i.customization || null,
    custom_size: i.custom_size || null,
    artwork: i.artwork || [],
  })), [cart]);

  return (
    <StoreContext.Provider value={{
      cart, cartPayload, cartCount, addToCart, updateQty, removeItem, clearCart, updateArtwork,
      customer, setCustomer, loginSuccess, logout, refreshCustomer,
      wishlist, toggleWishlist,
      cartOpen, setCartOpen, searchOpen, setSearchOpen, authOpen, setAuthOpen,
      settings,
    }}>
      {children}
    </StoreContext.Provider>
  );
}
