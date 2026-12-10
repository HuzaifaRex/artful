import React, { useEffect, useState, useRef, useCallback } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronLeft, ChevronRight, ArrowUpRight } from "lucide-react";
import useEmblaCarousel from "embla-carousel-react";
import { api, cachedGet } from "../lib/api";
import ProductCard from "../components/ProductCard";
import { ProductSkeleton } from "../components/Loader";
import { getIcon } from "../lib/icons";
import { sanitizeHtml } from "../lib/sanitizeHtml";

const REMOVED_HOME_COPY = /Handcrafted,\s*Thoughtful Packaging,\s*Made Personal,\s*Made to Last/gi;
function cleanHomepageCopy(value) {
  if (typeof value === "string") return value.replace(REMOVED_HOME_COPY, "").trim();
  if (Array.isArray(value)) return value.map(cleanHomepageCopy).filter(v => v !== "");
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k,v]) => [k, cleanHomepageCopy(v)]));
  return value;
}

/* ---------------- MEDIA-ONLY HERO CAROUSEL (admin controlled) ---------------- */
function safeDestination(value) {
  const url = String(value || "").trim();
  if (!url) return "";
  if (/^javascript:/i.test(url)) return "";
  if (url.startsWith("/") || url.startsWith("#")) return url;
  try { const parsed = new URL(url, window.location.origin); return ["http:", "https:"].includes(parsed.protocol) ? parsed.href : ""; } catch { return ""; }
}

function MobileCategoryCircles() {
  const [cats, setCats] = useState([]);
  useEffect(() => { cachedGet("/categories").then(({ data }) => setCats(data.items || [])).catch(() => setCats([])); }, []);
  if (!cats.length) return null;
  return (
    <section className="artful-mobile-categories px-3" aria-label="Shop by category" data-testid="mobile-category-circles">
      <div className="artful-mobile-category-track hide-scrollbar">
        {cats.map((c) => <Link key={c.slug} to={`/categories/${c.slug}`} className="artful-mobile-category" data-testid={`mobile-category-${c.slug}`}>
          <div className="artful-mobile-category-image">{c.image ? <img src={c.image} alt={c.name} loading="lazy" decoding="async" /> : <span className="flex w-full h-full items-center justify-center text-plum text-lg">{String(c.name || "?").slice(0,1)}</span>}</div>
          <div className="artful-mobile-category-name text-ink-secondary">{c.name}</div>
        </Link>)}
      </div>
    </section>
  );
}

function HeroCarousel({ section, banners = [] }) {
  const cmsSlides = section?.slides?.length ? section.slides : (section ? [{ ...section }] : []);
  const activeBanners = banners.filter((b) => String(b.status || "Active").toLowerCase() === "active");
  const source = activeBanners.length ? activeBanners : cmsSlides;
  const slides = source.map((s, idx) => {
    const mediaType = String(s.media_type || (s.video || s.video_url ? "video" : "image")).toLowerCase() === "video" ? "video" : "image";
    const media = mediaType === "video" ? (s.video || s.video_url || s.media_url || "") : (s.image || s.media_url || "");
    return { id: s.id || idx, mediaType, media, destination: safeDestination(s.destination_url || s.url || s.cta_link) };
  }).filter((s) => !!s.media);
  const [emblaRef, embla] = useEmblaCarousel({ loop: slides.length > 1, duration: 30 });
  const [selected, setSelected] = useState(0);
  useEffect(() => {
    if (!embla || slides.length < 2) return;
    const onSelect = () => setSelected(embla.selectedScrollSnap());
    embla.on("select", onSelect); onSelect();
    const timer = setInterval(() => embla.scrollNext(), 6000);
    return () => { clearInterval(timer); embla.off("select", onSelect); };
  }, [embla, slides.length]);

  if (!slides.length) return null;
  return (
    <section className="bg-surface" data-testid="hero-section">
      <div className="artful-hero-media-wrap">
        <div className="overflow-hidden rounded-[15px]" ref={emblaRef}>
          <div className="flex">
            {slides.map((slide, idx) => {
              const media = slide.mediaType === "video"
                ? <video src={slide.media} muted autoPlay={selected === idx} loop playsInline preload={selected === idx ? "metadata" : "none"} className="artful-hero-media" data-testid={`hero-video-${idx}`} />
                : <img src={slide.media} alt="ARTFUL home banner" loading={idx === 0 ? "eager" : "lazy"} fetchPriority={idx === 0 ? "high" : "auto"} decoding="async" className="artful-hero-media" data-testid={`hero-image-${idx}`} />;
              return <div key={slide.id || idx} className="min-w-0 flex-0-0-70 mx-auto px-1 md:px-3">
                {slide.destination ? <a href={slide.destination} className="block" aria-label="Open banner destination">{media}</a> : media}
              </div>;
            })}
          </div>
        </div>
      </div>
      {slides.length > 1 && <div className="flex items-center justify-center gap-2 py-2" data-testid="hero-dots">{slides.map((slide, i) => <button key={slide.id || i} onClick={() => embla?.scrollTo(i)} aria-label={`Go to banner ${i + 1}`} className={`h-1.5 rounded-full transition-all ${selected === i ? "w-7 bg-plum" : "w-2 bg-plum/30"}`} />)}</div>}
    </section>
  );
}


function AllProductsSection() {
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(null);
  const [loading, setLoading] = useState(false);
  const sectionRef = useRef(null);
  const sentinelRef = useRef(null);
  const requestRef = useRef(false);
  const startedRef = useRef(false);
  const loadNext = useCallback(async () => {
    if (requestRef.current || (pages !== null && page > pages)) return;
    requestRef.current = true; setLoading(true);
    try {
      const { data } = await api.get(`/products?page=${page}&page_size=24&sort=newest`);
      setItems(current => page === 1 ? (data.items || []) : [...current, ...(data.items || [])]);
      setPages(data.pages || 1);
      setPage(current => current + 1);
    } catch { setPages(0); }
    finally { requestRef.current = false; setLoading(false); }
  }, [page, pages]);
  // Defer the first products request until this section is close to the viewport.
  useEffect(() => {
    const node = sectionRef.current;
    if (!node) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) {
        observer.disconnect();
        if (!startedRef.current) {
          startedRef.current = true;
          loadNext();
        }
      }
    }, { rootMargin: "900px 0px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [loadNext]);
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || (pages !== null && page > pages)) return;
    const observer = new IntersectionObserver(entries => { if (entries[0]?.isIntersecting) loadNext(); }, { rootMargin: "700px 0px" });
    observer.observe(node); return () => observer.disconnect();
  }, [loadNext, pages, page]);
  return (
    <section ref={sectionRef} className="container-artful py-8 sm:py-10" data-testid="homepage-all-products">
      <header className="text-left w-full mb-6 sm:mb-8">
        <h2 className="section-title">Explore All ARTFUL Creations</h2>
        <p className="text-ink-secondary mt-2">Discover our complete collection of handcrafted pieces, gifts and everyday favourites.</p>
      </header>
      {items.length > 0 && <div className="artful-product-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-4 sm:gap-x-5 gap-y-6" data-testid="homepage-all-products-grid">
        {items.map((product, index) => <ProductCard key={product.id} product={product} index={index} />)}
      </div>}
      {loading && <div className="text-center py-6 text-sm text-ink-muted" role="status">Loading more products…</div>}
      {pages !== null && page > pages && items.length > 0 && <p className="text-center text-sm text-ink-muted py-6">You’ve reached the end of our collection.</p>}
      {pages === 0 && items.length === 0 && <p className="text-center py-8 text-ink-muted">Products will appear here once they are published.</p>}
      <div ref={sentinelRef} aria-hidden="true" className="h-2" />
      {!loading && pages !== null && page <= pages && <div className="text-center py-3"><button type="button" className="btn-outline" onClick={loadNext}>Load more products</button></div>}
    </section>
  );
}

/* ---------------- OTHER SECTIONS ---------------- */
function ProductRail({ heading, subheading, collectionSlug }) {
  const [items, setItems] = useState(null);
  const sectionRef = useRef(null);
  useEffect(() => {
    const node = sectionRef.current;
    if (!node) return;
    let active = true;
    const observer = new IntersectionObserver((entries) => {
      if (!entries[0]?.isIntersecting) return;
      observer.disconnect();
      api.get(`/products?collection=${collectionSlug}&page_size=8`).then(({ data }) => {
        if (active) setItems(data.items || []);
      }).catch(() => { if (active) setItems([]); });
    }, { rootMargin: "700px 0px" });
    observer.observe(node);
    return () => { active = false; observer.disconnect(); };
  }, [collectionSlug]);
  return (
    <section ref={sectionRef} className="container-artful py-16 lg:py-20" data-testid={`rail-${collectionSlug}`}>
      <div className="flex items-end justify-between mb-10">
        <div>
          <h2 className="section-title">{heading}</h2>
          {subheading && <p className="text-ink-secondary mt-2 max-w-md">{subheading}</p>}
        </div>
        <Link to={`/collections/${collectionSlug}`} className="btn-ghost !px-0 hidden sm:flex">View All <ArrowRight size={15} /></Link>
      </div>
      <div className="artful-product-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-4 sm:gap-x-5 gap-y-6 sm:gap-y-10">
        {!items ? [0, 1, 2, 3].map((i) => <ProductSkeleton key={i} />)
          : items.slice(0, 4).map((p, i) => <ProductCard key={p.id} product={p} index={i} />)}
      </div>
    </section>
  );
}

function CategoriesSection({ s }) {
  const [cats, setCats] = useState([]);
  useEffect(() => { cachedGet("/categories").then(({ data }) => setCats(data.items || [])).catch(() => {}); }, []);

  return (
    <section className="container-artful py-16 lg:py-20 hidden" data-testid="featured-categories-section">
      <style>{`
        @font-face {
          font-family: 'Arcon';
          src: url('/fonts/Arcon-Regular.20261210.otf') format('opentype');
          font-style: normal;
          font-weight: 400;
          font-display: swap;
        }
        .artful-category-name { font-family: 'Arcon', serif; }
      `}</style>

      <div className="text-center mb-10 lg:mb-12">
        <h2 className="section-title">{s.heading}</h2>
        {s.subheading && <p className="text-ink-secondary mt-2 max-w-xl mx-auto">{s.subheading}</p>}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-4 lg:gap-6" data-testid="featured-categories-grid">
        {cats.slice(0, 8).map((c, i) => {
          const IconCmp = getIcon(c.icon);
          return (
            <Link
              key={c.slug}
              to={`/categories/${c.slug}`}
              className="artful-home-category group flex flex-col items-center text-center overflow-hidden rounded-2xl bg-transparent hover:-translate-y-1 transition-all duration-300 animate-fadeUp"
              style={{ animationDelay: `${(i % 4) * 60}ms` }}
              data-testid={`category-${c.slug}`}
            >
              <div className="artful-home-category-image relative aspect-square overflow-hidden bg-surface rounded-full">
                <img
                  src={c.image}
                  alt={c.name}
                  loading="lazy" decoding="async"
                  className="w-full h-full object-contain transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                />
                <div className="absolute inset-x-3 top-3 flex items-center justify-between">
                  <div className="w-9 h-9 rounded-full bg-white/90 backdrop-blur-sm border border-white/70 text-plum flex items-center justify-center shadow-sm">
                    <IconCmp size={16} strokeWidth={1.7} />
                  </div>
                  <div className="w-9 h-9 rounded-full bg-white/90 backdrop-blur-sm border border-white/70 text-plum flex items-center justify-center opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-300 shadow-sm">
                    <ArrowUpRight size={16} strokeWidth={1.7} />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-center gap-2 px-2 py-3">
                <div className="min-w-0">
                  <h3 className="artful-category-name text-[0.92rem] sm:text-[1.25rem] text-plum-wine leading-tight truncate">{c.name}</h3>
                  
                </div>
                
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function OccasionSection({ s }) {
  return (
    <section className="bg-surface py-16 lg:py-20" data-testid="gift-by-occasion-section">
      <div className="container-artful text-center">
        <h2 className="section-title">{s.heading}</h2>
        <p className="text-ink-secondary mt-2 mb-10">{s.subheading}</p>
        <div className="flex flex-wrap justify-center gap-3">
          {(s.items || []).map((it, index) => {
            const label = String(it?.label || "");
            const link = it?.link || "#";
            if (!label) return null;
            return (
              <Link key={it?.id || label || index} to={link} className="px-7 py-3.5 bg-cream border border-line text-sm text-plum hover:bg-plum hover:text-white transition-colors" data-testid={`occasion-${label.toLowerCase().replace(/\s+/g, "-")}`}>{label}</Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function BannerSection({ s }) {
  const mediaType = String(s.media_type || (s.video || s.video_url ? "video" : "image")).toLowerCase();
  const src = mediaType === "video" ? (s.video_url || s.video) : s.image;
  const href = safeDestination(s.destination_url || s.url || s.cta_link);
  if (!src) return null;
  const media = mediaType === "video"
    ? <video src={src} muted autoPlay loop playsInline preload="none" className="artful-hero-media" />
    : <img src={src} alt="ARTFUL featured banner" loading="lazy" decoding="async" className="artful-hero-media" />;
  return <section className="container-artful py-5 lg:py-8" data-testid="featured-collection-banner"><div className="artful-hero-media-wrap rounded-[15px] overflow-hidden">{href ? <a href={href} className="block">{media}</a> : media}</div></section>;
}

function StorySection({ s }) {
  return (
    <section className="container-artful py-16 lg:py-24" data-testid="brand-story-vignette">
      <div className="grid lg:grid-cols-2 gap-12 lg:gap-20 items-center">
        <div className="relative aspect-[4/3] overflow-hidden hover-zoom"><img src={s.image} alt="story" className="w-full h-full object-cover" /></div>
        <div>
          <p className="label-caption mb-5">Our Story</p>
          <h2 className="section-title mb-6">{s.heading}</h2>
          <p className="text-ink-secondary text-lg leading-relaxed">{s.subheading}</p>
          <Link to={s.cta_link || "/our-story"} className="btn-outline mt-8">{s.cta_text}</Link>
        </div>
      </div>
    </section>
  );
}

/* Redesigned "Why ARTFUL" — eye-catching cards with icons & hover accents */
function ValuesSection({ s }) {
  return (
    <section className="relative bg-plum text-cream py-20 lg:py-28 overflow-hidden" data-testid="why-artful-section">
      <div className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full bg-gold/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -left-24 w-96 h-96 rounded-full bg-accent/10 blur-3xl" />
      <div className="container-artful relative">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <p className="label-caption !text-gold-soft mb-4">The ARTFUL Difference</p>
          <h2 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-light">{s.heading}</h2>
          {s.subheading && <p className="text-cream/70 mt-4">{s.subheading}</p>}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5 lg:gap-6">
          {(s.items || []).slice().sort((a, b) => Number(a.order || 0) - Number(b.order || 0)).filter((v) => v.visible !== false).map((v, i) => {
            const IconCmp = getIcon(v.icon);
            return (
              <div key={i} className="group relative bg-cream/[0.06] hover:bg-cream/[0.1] border border-cream/10 rounded-2xl p-7 transition-all duration-300 hover:-translate-y-1.5 animate-fadeUp" style={{ animationDelay: `${i * 80}ms` }} data-testid={`value-card-${i}`}>
                <div className="w-14 h-14 rounded-full bg-gold/90 text-plum-wine flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-300"><IconCmp size={24} /></div>
                <span className="absolute top-6 right-7 font-serif text-4xl text-cream/10 group-hover:text-gold/25 transition-colors">0{i + 1}</span>
                <h3 className="font-serif text-xl mb-2">{v.title}</h3>
                <div className="text-cream/65 text-sm leading-relaxed artful-home-card-description" dangerouslySetInnerHTML={{ __html: sanitizeHtml(v.desc ?? v.description ?? "") }} />
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* Replaces the old newsletter block — a meaningful trust/promise band */
function PromiseSection({ s }) {
  return (
    <section className="container-artful py-16 lg:py-24" data-testid="artful-promise-section">
      <div className="text-center max-w-2xl mx-auto mb-12">
        <h2 className="section-title">{s.heading}</h2>
        {s.subheading && <p className="text-ink-secondary mt-3">{s.subheading}</p>}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        {(s.items || []).slice().sort((a, b) => Number(a.order || 0) - Number(b.order || 0)).filter((it) => it.visible !== false).map((it, i) => {
          const IconCmp = getIcon(it.icon);
          return (
            <div key={i} className="flex items-start gap-4 p-6 rounded-2xl border border-line bg-surface hover:border-plum transition-colors animate-fadeUp" style={{ animationDelay: `${i * 70}ms` }} data-testid={`promise-card-${i}`}>
              <span className="w-11 h-11 rounded-full bg-plum-light text-plum flex items-center justify-center shrink-0"><IconCmp size={20} /></span>
              <div><h3 className="text-sm font-semibold text-ink">{it.title}</h3><div className="text-xs text-ink-muted mt-1 leading-relaxed artful-home-card-description" dangerouslySetInnerHTML={{ __html: sanitizeHtml(it.desc ?? it.description ?? "") }} /></div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function isRemovedHomepageSection(section) {
  const fields = [section?.heading, section?.title, section?.subheading, section?.description, section?.eyebrow];
  return fields.some((value) => typeof value === "string" && /for every little things? you create/i.test(value.replace(/\s+/g, " ").trim()));
}

function isJustArrivedSection(section) {
  const label = [section?.heading, section?.title, section?.collection_slug, section?.slug]
    .filter(Boolean).join(" ").toLowerCase().replace(/[-_]+/g, " ");
  return section?.type === "product_rail" && /just\s*arrived/.test(label);
}

export default function Home() {
  const [data, setData] = useState(null);
  useEffect(() => { api.get("/cms/homepage").then(({ data }) => setData(data)).catch(() => setData({ sections: [] })); }, []);
  if (!data) return <div className="min-h-screen" />;

  const sections = (data.sections || [])
    .map(cleanHomepageCopy)
    .filter((s) => !isRemovedHomepageSection(s))
    .filter((s) => [s.heading, s.title, s.subheading, s.description].filter(Boolean).join(" ").trim().length > 0 || s.type === "hero");
  const heroSection = sections.find((s) => s.type === "hero");
  const contentSections = sections.filter((s) => s.type !== "hero");
  const justArrivedIndex = contentSections.findIndex(isJustArrivedSection);
  const insertAfterIndex = justArrivedIndex >= 0 ? justArrivedIndex : contentSections.findIndex((s) => s.type === "product_rail");
  let allProductsInserted = false;

  return (
    <div className="artful-homepage">
      <MobileCategoryCircles />
      {heroSection && <HeroCarousel section={heroSection} banners={data.banners || []} />}
      {contentSections.map((s, index) => {
        let sectionNode = null;
        switch (s.type) {
          case "categories": sectionNode = <CategoriesSection key={s.id} s={s} />; break;
          case "product_rail": sectionNode = <ProductRail key={s.id} heading={s.heading} subheading={s.subheading} collectionSlug={s.collection_slug} />; break;
          case "occasion": sectionNode = <OccasionSection key={s.id} s={s} />; break;
          case "banner": sectionNode = <BannerSection key={s.id} s={s} />; break;
          case "story": sectionNode = <StorySection key={s.id} s={s} />; break;
          case "values": sectionNode = <ValuesSection key={s.id} s={s} />; break;
          case "promise": sectionNode = <PromiseSection key={s.id} s={s} />; break;
          default: break;
        }
        const addAllProductsHere = !allProductsInserted && index === insertAfterIndex;
        if (addAllProductsHere) allProductsInserted = true;
        return <React.Fragment key={s.id || `${s.type}-${index}`}>{sectionNode}{addAllProductsHere && <AllProductsSection />}</React.Fragment>;
      })}
      {!allProductsInserted && <AllProductsSection />}
    </div>
  );
}
