'use client';
import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { toast } from 'sonner';
import { formatPrice } from '@/lib/utils/whatsapp';
import { useMobileCardFocus } from '@/lib/hooks/useMobileCardFocus';
import { useCartStore } from '@/lib/store/cartStore';
import { useWishlist } from '@/components/store/product-card/hooks/useWishlist';
import { flyToCart } from '@/lib/utils/flyAnimation';
import { ProductCardBadges } from '@/components/store/product-card/ProductCardBadges';
import { ImageLoadingPlaceholder } from '@/components/common/ImageLoadingPlaceholder';
import { saveScrollPosition } from '@/lib/navigation/navigationMemory';
import variants from './card-variants.json';
import { useProductOpenIntent } from '@/components/store/product-card/hooks/useProductOpenIntent';
import ProductOpenOverlay from '@/components/store/product-card/ProductOpenOverlay';

import type { CardProduct, CardVariant } from './types';
import { getSharedTitleClampClass } from '@/lib/utils/styles';
import type { StoreSettings } from '@/lib/types';
import { QuickViewSkeleton } from '@/components/store/QuickViewSkeleton';

const QuickViewModal = dynamic(() => import('@/components/store/QuickViewModal'), { ssr: false, loading: () => <QuickViewSkeleton /> });

const money = (n: number, symbol?: string) => formatPrice(n, symbol);
const bg = (c: { color: string; color2?: string }) => c.color2 ? `linear-gradient(135deg,${c.color} 50%,${c.color2} 50%)` : c.color;
const Svg = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
const D = { heart: 'M12 20.5s-8-4.9-9-10C2.4 7 4.5 4.5 7.3 4.5c1.9 0 3.5 1 4.7 2.7 1.2-1.7 2.8-2.7 4.7-2.7 2.8 0 4.9 2.5 4.3 6-1 5.1-9 10-9 10z', eye: 'M1.5 12S5.5 5 12 5s10.5 7 10.5 7-4 7-10.5 7S1.5 12 1.5 12zM12 9a3 3 0 100 6 3 3 0 000-6z', bag: 'M5 8h14l1 13H4zM8.5 8V6a3.5 3.5 0 017 0v2' };

export function ProductCard({ product: p, variant, limit, currencySymbol, cardMobileActivation = 'scroll', settings, originalSettings, onWishlist, onQuickView, onAddToCart }: {
  product: CardProduct; variant: CardVariant; limit: number; currencySymbol?: string; cardMobileActivation?: 'scroll' | 'touch' | 'off'; settings?: { title_line_limit?: string } | null; originalSettings?: StoreSettings | null;
  onWishlist?: (e: React.MouseEvent, p: CardProduct) => void; onQuickView?: (p: CardProduct) => void; onAddToCart?: (e: React.MouseEvent, p: CardProduct) => void;
}) {
  const v = variants[variant];
  // Shared open behaviour (SSOT): warm the product route on intent (hover /
  // touch / focus) and on settle, and show instant "opening" feedback from the
  // first tap frame so opening a product is never silent.
  const { warmLikely, beginOpen, isOpening, intentProps } = useProductOpenIntent(p.href);
  const { cardRef, setManualFocus } = useMobileCardFocus<HTMLElement>(cardMobileActivation, warmLikely);
  const addItem = useCartStore((state) => state.addItem);
  const { isInWishlist, toggleWishlist } = useWishlist(p.id, p.image);
  const [sel, setSel] = useState(0);
  const [userSelected, setUserSelected] = useState(false);
  const [hoveredSwatch, setHoveredSwatch] = useState<number | null>(null);
  const [quickViewOpen, setQuickViewOpen] = useState(false);
  const [heartPop, setHeartPop] = useState(false);
  const [addingFeedback, setAddingFeedback] = useState(false);

  const sale = !!p.compareAt && p.compareAt > p.price;
  const pct = sale ? Math.round(((p.compareAt! - p.price) / p.compareAt!) * 100) : 0;
  const shown = p.swatches.slice(0, limit);

  // Collect all applicable badges for this card
  const allBadges: Array<{ text: string; bg?: string; color?: string; type: string }> = [];
  if (p.badges && p.badges.length > 0) {
    allBadges.push(...p.badges);
  } else {
    if (sale) {
      allBadges.push({ text: `-${pct}%`, type: 'sale' });
    }
    if (p.source?.is_featured) {
      const feat = p.source.custom_badge?.name?.toLowerCase() === 'featured' ? p.source.custom_badge : null;
      allBadges.push({
        text: feat?.name || 'FEATURED',
        bg: feat?.bg_color || '#e94560',
        color: feat?.text_color || '#ffffff',
        type: 'featured',
      });
    }
    if (p.source?.custom_badge && p.source.badge_enabled !== false && (!p.source.is_featured || p.source.custom_badge.name.toLowerCase() !== 'featured')) {
      allBadges.push({
        text: p.source.custom_badge.name,
        bg: p.source.custom_badge.bg_color,
        color: p.source.custom_badge.text_color,
        type: 'custom',
      });
    }
    const isOutOfStock = p.source ? (!p.source.is_service && ((p.source.has_variants && p.source.variants?.length) ? p.source.variants.filter((v: { is_active?: boolean; stock?: number }) => v.is_active !== false).every((v: { stock?: number }) => (Number(v.stock) || 0) <= 0) : (Number(p.source.stock) || 0) <= 0)) : false;

    if (isOutOfStock) {
      allBadges.length = 0;
      allBadges.push({ text: 'Sold Out', type: 'soldout', bg: '#111827', color: '#ffffff' });
    } else if (!p.source?.is_service && p.source?.stock && p.source.stock > 0 && p.source.stock <= 8) {
      allBadges.push({ text: 'Limited', type: 'limited' });
    }
    if (p.badge && allBadges.length === 0) {
      allBadges.push({ text: p.badge, type: 'pct' });
    }
  }

  const isOutOfStock = p.source ? (!p.source.is_service && ((p.source.has_variants && p.source.variants?.length) ? p.source.variants.filter((v: { is_active?: boolean; stock?: number }) => v.is_active !== false).every((v: { stock?: number }) => (Number(v.stock) || 0) <= 0) : (Number(p.source.stock) || 0) <= 0)) : false;

  const img1 = (p.swatchNode !== undefined ? (p.image || p.swatches[sel]?.image) : (p.swatches[sel]?.image || p.image)) as string;
  const [imgLoaded, setImgLoaded] = useState(false);
  const [mountSecondary, setMountSecondary] = useState(false);
  const prevImgRef = useRef(img1);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    if (!p.image2 || mountSecondary) return;
    const t = setTimeout(() => setMountSecondary(true), 1200);
    return () => clearTimeout(t);
  }, [p.image2, mountSecondary]);

  useEffect(() => {
    if (prevImgRef.current !== img1) {
      prevImgRef.current = img1;
      setImgLoaded(false);
    }
    if (imgRef.current?.complete) {
      setImgLoaded(true);
    }
  }, [img1]);

  const stars = <span className="stars" style={{ '--r': p.rating || 0 } as React.CSSProperties}><i /></span>;

  const titleClampClass = getSharedTitleClampClass(settings?.title_line_limit);
  const vendor = <div className="el vendor">{p.vendor}</div>;
  const rating = <div className="el rating">{stars}{!!p.rating && <small>({p.reviewCount ?? p.rating})</small>}</div>;
  const title = <Link prefetch={false} {...intentProps} className={`el title ttl ${titleClampClass}`} href={p.href} onClick={() => { saveScrollPosition(p.id); beginOpen(); }}>{p.title}</Link>;
  const desc = <div className="el desc">{p.description}</div>;
  const price = (
    <div className={`el price${sale ? ' on-sale' : ''}`}>
      {p.hasPriceRange && <span className="from">From</span>}
      <span className="sale">{money(p.price, currencySymbol)}</span>
      {sale && <><span className="old">{money(p.compareAt!, currencySymbol)}</span></>}
    </div>
  );
  const more = null;
  const sw = p.swatchNode !== undefined ? (
    <div className="el swatches">{p.swatchNode}</div>
  ) : (
    <div className="el swatches">
      {shown.length > 0 && <div className="sws">
        {shown.map((c, i) => <span key={i} className={`sw${i === sel ? ' on' : ''}`} style={{ '--c': bg(c) } as React.CSSProperties}
          onMouseEnter={() => {
            setSel(i);
            setHoveredSwatch(i);
          }}
          onMouseLeave={() => setHoveredSwatch(null)}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setSel(i);
            setUserSelected(true);
          }} />)}
        {p.swatches.length > limit && <span className="more">+{p.swatches.length - limit}</span>}
      </div>}
    </div>
  );
  const body = v.lock === '04' ? <><div className="vrow">{vendor}{rating}</div>{title}{desc}{price}{sw}</>
    : v.lock === '05' ? <>{vendor}{sw}{title}{desc}{price}<div className="brow">{rating}{more}</div></>
      : <>{vendor}{rating}{title}{desc}{price}{sw}{more}</>;

  const handleDefaultAddToCart = (target?: HTMLElement | null) => {
    const sourceProduct = p.source;
    if (!sourceProduct) return;

    if (sourceProduct.has_variants) {
      const activeVars = (sourceProduct.variants || []).filter(v => v.active);
      if (activeVars.length === 1) {
        const flyTarget = target || cardRef.current;
        flyToCart(flyTarget, p.image, p.id, undefined, () => {
          addItem(sourceProduct, activeVars[0], [], 1);
          toast.success(`${p.title} added to cart!`);
        });
        return;
      }
      if (onQuickView) {
        onQuickView(p);
      } else {
        setQuickViewOpen(true);
      }
      return;
    }

    const flyTarget = target || cardRef.current;
    flyToCart(flyTarget, p.image, p.id, undefined, () => {
      addItem(sourceProduct, undefined, [], 1);
      toast.success(`${p.title} added to cart!`);
    });
  };

  const hasHoveredVariant = hoveredSwatch !== null || (p.swatchNode !== undefined && p.image2 === null);

  return (
    <>
      <article
        className={`pc${hasHoveredVariant ? ' has-hovered-variant' : ''}`}
        id={`product-card-${p.id}`}
        data-product-id={p.id}
        ref={cardRef}
        onPointerEnter={() => setMountSecondary(true)}
        onPointerDown={(e) => {
          setMountSecondary(true);
          if (e.pointerType === 'touch') setManualFocus();
        }}
      >
        <div className="pc-media">
          <Link prefetch={false} {...intentProps} className="ovl" href={p.href} aria-label={p.title} onClick={() => { saveScrollPosition(p.id); beginOpen(); }} />
          <ImageLoadingPlaceholder
            style={originalSettings?.image_loading_style}
            logoUrl={originalSettings?.logo_url}
            storeName={originalSettings?.store_name}
            isLoaded={imgLoaded}
          />
          <img
            ref={imgRef}
            className="i1"
            src={img1}
            alt=""
            loading="lazy"
            decoding="async"
            onLoad={() => setImgLoaded(true)}
            onError={() => setImgLoaded(true)}
          />
          {p.image2 && mountSecondary && !userSelected && hoveredSwatch === null && (
            <img className="i2" src={p.image2} alt="" loading="lazy" decoding="async" fetchPriority="low" />
          )}
          {p.source ? (
            <ProductCardBadges
              product={p.source}
              currentPrice={p.price}
              currentComparePrice={p.compareAt}
            />
          ) : allBadges.length > 0 && (
            <div className="bdg-container">
              {allBadges.map((b, idx) => (
                <span
                  key={idx}
                  className={`bdg bdg-${b.type || 'sale'}`}
                  style={{
                    ...(b.bg ? { backgroundColor: b.bg, '--bdg-bg': b.bg } : {}),
                    ...(b.color ? { color: b.color, '--bdg-color': b.color } : {}),
                  } as React.CSSProperties}
                >
                  {b.text}
                </span>
              ))}
            </div>
          )}
          {/* UNIFIED ACTION RAIL: wishlist + quick view + cart ek container, saath spawn */}
          <div className="pc-actions">
            <button
              type="button"
              className={`act wish${isInWishlist ? ' on' : ''}${heartPop ? ' heart-react-pop' : ''}`}
              aria-label="Add to wishlist"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setHeartPop(true);
                setTimeout(() => setHeartPop(false), 400);
                if (onWishlist) { onWishlist(e, p); return; }
                toggleWishlist(e);
              }}
            >
              <Svg d={D.heart} />
              <span className="lbl">Add to wishlist</span>
            </button>
            <button type="button" className="act qv" aria-label="Quick view" onClick={e => { e.preventDefault(); e.stopPropagation(); if (onQuickView) { onQuickView(p); return; } setQuickViewOpen(true); }}><Svg d={D.eye} /><span className="lbl">Quick view</span></button>
            {!v.cta && (
              <button
                type="button"
                disabled={isOutOfStock}
                className={`act cart${isOutOfStock ? ' disabled opacity-50 cursor-not-allowed' : ''}${addingFeedback ? ' scale-95 ring-2 ring-emerald-500/40' : ''}`}
                aria-label={isOutOfStock ? "Sold out" : "Add to cart"}
                onClick={e => {
                  if (isOutOfStock) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setAddingFeedback(true);
                  setTimeout(() => setAddingFeedback(false), 750);
                  if (onAddToCart) { onAddToCart(e, p); return; }
                  handleDefaultAddToCart(e.currentTarget);
                }}
              >
                <Svg d={D.bag} />
                <span className="lbl">{isOutOfStock ? "SOLD OUT" : addingFeedback ? "ADDED ✓" : "ADD TO CART"}</span>
              </button>
            )}
            {!!v.hstars && <div className="hstars">{stars}</div>}
          </div>
        </div>
        <div className={`pc-body${v.lock ? " locked" : ""}`}>
          {body}
          {!!v.cta && (
            <button
              type="button"
              disabled={isOutOfStock}
              className={`cta cart${isOutOfStock ? ' opacity-60 cursor-not-allowed bg-gray-500' : ''}${addingFeedback ? ' opacity-90 scale-[0.98]' : ''}`}
              onClick={(e) => {
                if (isOutOfStock) return;
                e.preventDefault();
                e.stopPropagation();
                setAddingFeedback(true);
                setTimeout(() => setAddingFeedback(false), 750);
                if (onAddToCart) { onAddToCart(e, p); return; }
                handleDefaultAddToCart(e.currentTarget);
              }}
            >
              {isOutOfStock ? "SOLD OUT" : addingFeedback ? "ADDED ✓" : "ADD TO CART"}
            </button>
          )}
        </div>

        {/* Instant "opening" feedback — covers the tap → route-commit gap */}
        <ProductOpenOverlay show={isOpening} />
      </article>
      {quickViewOpen && p.source && (originalSettings || settings) && (
        <QuickViewModal product={p.source} settings={(originalSettings || settings) as StoreSettings} onClose={() => setQuickViewOpen(false)} />
      )}
    </>
  );
}
