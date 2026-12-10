import React, { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { Toaster } from "sonner";
import { StoreProvider, useStore } from "./context/StoreContext";
import { ThemeProvider } from "./context/ThemeContext";
import { api } from "./lib/api";
import Layout from "./components/Layout";
import ScrollToTop from "./components/ScrollToTop";
import CookieConsent from "./components/CookieConsent";

const Home = lazy(() => import("./pages/Home"));
const Shop = lazy(() => import("./pages/Shop"));
const ProductDetail = lazy(() => import("./pages/ProductDetail"));
const CategoryPage = lazy(() => import("./pages/CategoryPage"));
const CollectionsList = lazy(() => import("./pages/CollectionsList"));
const CollectionPage = lazy(() => import("./pages/CollectionPage"));
const SearchPage = lazy(() => import("./pages/SearchPage"));
const CartPage = lazy(() => import("./pages/CartPage"));
const Checkout = lazy(() => import("./pages/Checkout"));
const OrderSuccess = lazy(() => import("./pages/OrderSuccess"));
const OrderProcessing = lazy(() => import("./pages/OrderProcessing"));
const TrackOrder = lazy(() => import("./pages/TrackOrder"));
const Account = lazy(() => import("./pages/Account"));
const CorporateGifting = lazy(() => import("./pages/CorporateGifting"));
const FAQPage = lazy(() => import("./pages/FAQPage"));
const StaticPage = lazy(() => import("./pages/StaticPage"));
const AboutPage = lazy(() => import("./pages/AboutPage"));
const OurStoryPage = lazy(() => import("./pages/OurStoryPage"));
const ContactPage = lazy(() => import("./pages/ContactPage"));
const NotFound = lazy(() => import("./pages/NotFound"));
const AdminLogin = lazy(() => import("./admin/AdminLogin"));
const AdminApp = lazy(() => import("./admin/AdminApp"));

// Tracks storefront visits (+ identity when signed in) so the admin Visitors page has data.
function VisitorTracker() {
  const location = useLocation();
  const { customer } = useStore();
  useEffect(() => {
    if (location.pathname.startsWith("/admin")) return;
    let vid = localStorage.getItem("artful_visitor_id");
    if (!vid) {
      vid = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
      localStorage.setItem("artful_visitor_id", vid);
    }
    const identity = customer ? { phone: customer.phone, email: customer.email, name: customer.name } : undefined;
    api.post("/track/visit", { visitor_id: vid, path: location.pathname, referrer: document.referrer, identity }).catch(() => {});
  }, [location.pathname, customer]);
  return null;
}

export default function App() {
  return (
    <ThemeProvider>
      <StoreProvider>
        <BrowserRouter>
          <ScrollToTop />
          <VisitorTracker />
          <Toaster position="top-center" richColors closeButton />
          <Suspense fallback={<div className="min-h-[35vh]" aria-busy="true" />}><Routes>
            <Route path="/admin/login" element={<AdminLogin />} />
            <Route path="/admin/*" element={<AdminApp />} />

            <Route element={<Layout />}>
              <Route path="/" element={<Home />} />
              <Route path="/shop" element={<Shop />} />
              <Route path="/products/:slug" element={<ProductDetail />} />
              <Route path="/categories" element={<Shop />} />
              <Route path="/categories/:slug" element={<CategoryPage />} />
              <Route path="/collections" element={<CollectionsList />} />
              <Route path="/collections/:slug" element={<CollectionPage />} />
              <Route path="/search" element={<SearchPage />} />
              <Route path="/cart" element={<CartPage />} />
              <Route path="/checkout" element={<Checkout />} />
              <Route path="/order-processing/:orderNumber" element={<OrderProcessing />} />
              <Route path="/order-success/:orderNumber" element={<OrderSuccess />} />
              <Route path="/track-order" element={<TrackOrder />} />
              <Route path="/account/*" element={<Account />} />
              <Route path="/gifts" element={<CollectionPage />} />
              <Route path="/corporate-gifting" element={<CorporateGifting />} />
              <Route path="/faq" element={<FAQPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/our-story" element={<OurStoryPage />} />
              <Route path="/contact" element={<ContactPage />} />
              <Route path="/shipping" element={<StaticPage slug="shipping" />} />
              <Route path="/shipping-policy" element={<StaticPage slug="shipping" />} />
              <Route path="/returns" element={<StaticPage slug="returns" />} />
              <Route path="/refund" element={<StaticPage slug="returns" />} />
              <Route path="/refunds" element={<StaticPage slug="returns" />} />
              <Route path="/return-policy" element={<StaticPage slug="returns" />} />
              <Route path="/refund-policy" element={<StaticPage slug="returns" />} />
              <Route path="/refund-return-policy" element={<StaticPage slug="returns" />} />
              <Route path="/returns-and-refunds" element={<StaticPage slug="returns" />} />
              <Route path="/privacy" element={<StaticPage slug="privacy" />} />
              <Route path="/privacy-policy" element={<StaticPage slug="privacy" />} />
              <Route path="/terms" element={<StaticPage slug="terms" />} />
              <Route path="/terms-conditions" element={<StaticPage slug="terms" />} />
              <Route path="/terms-and-conditions" element={<StaticPage slug="terms" />} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes></Suspense>
          <CookieConsent />
        </BrowserRouter>
      </StoreProvider>
    </ThemeProvider>
  );
}
