'use client';

import type { CartItem } from '@/lib/types';
import { getItemVariant, getItemImageUrl } from '@/lib/utils/formatVariant';
import { formatPaymentMethodLabel } from '@/lib/utils/paymentMethodLabel';

export interface OrderPdfInput {
  orderNumber: string;
  createdAt: string;
  storeName?: string;
  storeUrl?: string;
  logoUrl?: string;
  accentColor?: string;
  supportPhone?: string;
  supportEmail?: string;
  currencySymbol?: string;
  customerName?: string;
  phone?: string;
  email?: string;
  address?: string;
  apartment?: string;
  city?: string;
  postalCode?: string;
  paymentMethodName?: string;
  shippingMethodName?: string;
  orderStatus?: string;
  trackingNumber?: string;
  trackingUrl?: string;
  orderNote?: string;
  subtotal: number;
  discountAmount?: number;
  shippingCost: number;
  total: number;
  orderTrackUrl?: string;
  items: CartItem[];
}

interface JpegAsset {
  name: string;
  width: number;
  height: number;
  bytes: Uint8Array;
}

interface PdfLinkAnnot {
  pageIndex: number;
  rect: [number, number, number, number];
  uri: string;
}

type Rgb = [number, number, number];

function sanitizePdfText(raw: string): string {
  return String(raw || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\u00D7/g, 'x')
    .replace(/\u2022/g, '*')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapePdfLiteral(text: string): string {
  return sanitizePdfText(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function escapePdfUri(uri: string): string {
  return String(uri || '')
    .replace(/[\r\n\s]+/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function parseHexRgb(hex?: string, fallback: Rgb = [0.76, 0.09, 0.36]): Rgb {
  const clean = String(hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16) / 255,
      parseInt(clean.slice(2, 4), 16) / 255,
      parseInt(clean.slice(4, 6), 16) / 255,
    ];
  }
  return fallback;
}

function wrapText(text: string, maxChars: number): string[] {
  const clean = sanitizePdfText(text);
  if (!clean) return [''];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if ((current ? `${current} ${word}` : word).length <= maxChars) {
      current = current ? `${current} ${word}` : word;
    } else {
      if (current) lines.push(current);
      if (word.length > maxChars) {
        let rest = word;
        while (rest.length > maxChars) {
          lines.push(rest.slice(0, maxChars));
          rest = rest.slice(maxChars);
        }
        current = rest;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

function formatMoney(amount: number, symbol: string): string {
  const num = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${symbol} ${num.toLocaleString('en-US')}`;
}

function resolveAbsoluteUrl(rawUrl?: string | null, baseUrl?: string): string | null {
  const u = (rawUrl || '').trim();
  if (!u) return null;
  if (/^https?:\/\//i.test(u) || u.startsWith('data:')) return u;
  const origin = (baseUrl || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/$/, '');
  if (!origin) return null;
  return u.startsWith('/') ? `${origin}${u}` : `${origin}/${u}`;
}

function resolveItemImageUrl(item: CartItem, storeUrl?: string): string | null {
  return resolveAbsoluteUrl(getItemImageUrl(item), storeUrl);
}

async function fetchImageElement(src: string, timeoutMs = 3500): Promise<HTMLImageElement | null> {
  if (typeof window === 'undefined') return null;

  // Try CORS fetch -> ObjectURL first so Canvas is never tainted
  let objectUrl: string | null = null;
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(src, { mode: 'cors', signal: controller.signal });
    clearTimeout(t);
    if (res.ok) {
      const blob = await res.blob();
      objectUrl = URL.createObjectURL(blob);
    }
  } catch {
    objectUrl = null;
  }

  return await new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    let settled = false;
    const done = (val: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      resolve(val);
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    if (!objectUrl) img.crossOrigin = 'anonymous';
    img.onload = () => {
      clearTimeout(timer);
      done(img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null);
    };
    img.onerror = () => {
      clearTimeout(timer);
      done(null);
    };
    img.src = objectUrl || src;
  });
}

async function loadImageAsJpeg(
  rawUrl: string | null | undefined,
  maxW: number,
  maxH: number,
  assetName: string
): Promise<JpegAsset | null> {
  if (!rawUrl || typeof document === 'undefined') return null;
  const img = await fetchImageElement(rawUrl);
  if (!img) return null;

  try {
    const ratio = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
    const drawW = Math.max(16, Math.round(img.naturalWidth * ratio));
    const drawH = Math.max(16, Math.round(img.naturalHeight * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = drawW;
    canvas.height = drawH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, drawW, drawH);
    ctx.drawImage(img, 0, 0, drawW, drawH);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    const b64 = dataUrl.split(',')[1];
    if (!b64) return null;
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return { name: assetName, width: drawW, height: drawH, bytes };
  } catch {
    return null;
  }
}

export async function buildOrderReceiptPdfBytes(input: OrderPdfInput): Promise<Uint8Array> {
  const symbol = sanitizePdfText(input.currencySymbol || 'Rs.') || 'Rs.';
  const storeName = sanitizePdfText(input.storeName || 'Online Store') || 'Online Store';
  const accent = parseHexRgb(input.accentColor, [0.76, 0.09, 0.36]);
  const linkBlue: Rgb = [0.15, 0.39, 0.92];
  const baseUrl = (input.storeUrl || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/$/, '');

  // Preload store logo + unique product images in parallel
  const logoAbs = resolveAbsoluteUrl(input.logoUrl, baseUrl);
  const itemImgUrls = (input.items || []).map((item) => resolveItemImageUrl(item, baseUrl));
  const uniqueUrls = Array.from(new Set([logoAbs, ...itemImgUrls].filter((u): u is string => Boolean(u))));

  const loadedPairs = await Promise.all(
    uniqueUrls.map(async (u, idx) => {
      const isLogo = u === logoAbs;
      const asset = await loadImageAsJpeg(u, isLogo ? 220 : 144, isLogo ? 120 : 144, `Im${idx + 1}`);
      return [u, asset] as const;
    })
  );

  const assetMap = new Map<string, JpegAsset>();
  const allAssets: JpegAsset[] = [];
  for (const [u, asset] of loadedPairs) {
    if (asset) {
      assetMap.set(u, asset);
      allAssets.push(asset);
    }
  }

  const orderDate = (() => {
    try {
      return new Date(input.createdAt).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
    } catch {
      return input.createdAt;
    }
  })();

  const pages: string[][] = [];
  const annots: PdfLinkAnnot[] = [];
  let cmds: string[] = [];
  let y = 785;
  const pageIdx = () => pages.length;

  const startNewPage = () => {
    if (cmds.length > 0) pages.push(cmds);
    cmds = [];
    // Subtle top accent bar on continuation pages too
    cmds.push(`${accent[0].toFixed(3)} ${accent[1].toFixed(3)} ${accent[2].toFixed(3)} rg 0 837 595 5 re f`);
    y = 795;
  };

  const ensureSpace = (needed: number) => {
    if (y - needed < 56) {
      startNewPage();
    }
  };

  const drawText = (
    x: number,
    yPos: number,
    text: string,
    options?: { bold?: boolean; size?: number; color?: Rgb; alignRight?: boolean }
  ) => {
    const size = options?.size ?? 10;
    const font = options?.bold ? 'F2' : 'F1';
    const [r, g, b] = options?.color ?? [0.09, 0.11, 0.16];
    const escaped = escapePdfLiteral(text);
    const estWidth = escaped.length * size * 0.51;
    const finalX = options?.alignRight ? Math.max(36, x - estWidth) : x;
    cmds.push(`BT ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg /${font} ${size} Tf 1 0 0 1 ${finalX.toFixed(1)} ${yPos.toFixed(1)} Tm (${escaped}) Tj ET`);
  };

  const drawRect = (x: number, yPos: number, w: number, h: number, fillRgb?: Rgb, strokeRgb?: Rgb, lineW = 0.75) => {
    const op = fillRgb && strokeRgb ? 'B' : fillRgb ? 'f' : 'S';
    const parts: string[] = [];
    if (fillRgb) parts.push(`${fillRgb[0].toFixed(3)} ${fillRgb[1].toFixed(3)} ${fillRgb[2].toFixed(3)} rg`);
    if (strokeRgb) parts.push(`${lineW.toFixed(2)} w ${strokeRgb[0].toFixed(3)} ${strokeRgb[1].toFixed(3)} ${strokeRgb[2].toFixed(3)} RG`);
    parts.push(`${x.toFixed(1)} ${yPos.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re ${op}`);
    cmds.push(parts.join(' '));
  };

  const drawLine = (x1: number, y1: number, x2: number, y2: number, width = 0.75, color: Rgb = [0.88, 0.9, 0.94]) => {
    cmds.push(`${width.toFixed(2)} w ${color[0].toFixed(3)} ${color[1].toFixed(3)} ${color[2].toFixed(3)} RG ${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S`);
  };

  const drawImageFit = (asset: JpegAsset, boxX: number, boxY: number, boxW: number, boxH: number) => {
    const scale = Math.min(boxW / asset.width, boxH / asset.height);
    const w = asset.width * scale;
    const h = asset.height * scale;
    const dx = boxX + (boxW - w) / 2;
    const dy = boxY + (boxH - h) / 2;
    cmds.push(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${dx.toFixed(2)} ${dy.toFixed(2)} cm /${asset.name} Do Q`);
  };

  const addLink = (x: number, yBottom: number, w: number, h: number, uri?: string) => {
    if (!uri) return;
    annots.push({
      pageIndex: pageIdx(),
      rect: [x, yBottom, x + w, yBottom + h],
      uri,
    });
  };

  // Top Full-Width Brand Accent Bar
  drawRect(0, 836, 595, 6, accent);

  // Header Card (x=36..559, y=740..816)
  drawRect(36, 740, 523, 76, [0.973, 0.98, 0.988], [0.886, 0.91, 0.941], 0.8);

  const logoAsset = logoAbs ? assetMap.get(logoAbs) : undefined;
  if (logoAsset) {
    drawRect(48, 754, 48, 48, [1, 1, 1], [0.89, 0.91, 0.94], 0.6);
    drawImageFit(logoAsset, 50, 756, 44, 44);
  } else {
    drawRect(48, 754, 48, 48, accent);
    const initials = storeName.replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || 'TV';
    drawText(61, 773, initials, { bold: true, size: 16, color: [1, 1, 1] });
  }

  const brandX = 108;
  drawText(brandX, 787, storeName.toUpperCase(), { bold: true, size: 15, color: [0.07, 0.09, 0.15] });
  drawText(brandX, 772, 'OFFICIAL ORDER RECEIPT / INVOICE', { bold: true, size: 8, color: [0.42, 0.46, 0.54] });
  if (baseUrl) {
    const cleanDomain = baseUrl.replace(/^https?:\/\//i, '');
    drawText(brandX, 757, cleanDomain, { size: 8.5, color: linkBlue });
    addLink(brandX, 754, Math.max(90, cleanDomain.length * 4.8), 14, baseUrl);
  }

  // Right side of Header: Order #, Date, Status Badge
  drawText(545, 790, `Order #${input.orderNumber}`, { bold: true, size: 13.5, color: [0.07, 0.09, 0.15], alignRight: true });
  drawText(545, 774, orderDate, { size: 8.5, color: [0.42, 0.46, 0.54], alignRight: true });

  const statusLabel = sanitizePdfText((input.orderStatus || 'Confirmed').toUpperCase());
  const badgeW = Math.max(72, statusLabel.length * 5.8 + 18);
  const badgeX = 545 - badgeW;
  const isCancelled = /cancel|refund/i.test(statusLabel);
  drawRect(
    badgeX,
    749,
    badgeW,
    18,
    isCancelled ? [0.996, 0.886, 0.886] : [0.859, 0.988, 0.906],
    isCancelled ? [0.988, 0.647, 0.647] : [0.525, 0.937, 0.675],
    0.6
  );
  drawText(badgeX + 9, 754.5, statusLabel, {
    bold: true,
    size: 8,
    color: isCancelled ? [0.72, 0.11, 0.11] : [0.02, 0.47, 0.27],
  });

  // Two-column Side-by-Side Cards: Customer & Payment/Tracking
  const cardTop = 726;
  const leftLines: Array<{ text: string; bold?: boolean; color?: Rgb; uri?: string }> = [];
  leftLines.push({ text: input.customerName || 'Guest Customer', bold: true, color: [0.07, 0.09, 0.15] });
  if (input.phone) {
    leftLines.push({
      text: `Phone: ${input.phone}`,
      color: [0.04, 0.45, 0.3],
      uri: `tel:${input.phone.replace(/[\s\-()]/g, '')}`,
    });
  }
  if (input.email) {
    leftLines.push({
      text: `Email: ${input.email}`,
      color: linkBlue,
      uri: `mailto:${input.email}`,
    });
  }
  const fullAddr = [input.address, input.apartment, input.city, input.postalCode].filter(Boolean).join(', ');
  if (fullAddr) {
    wrapText(fullAddr, 37).forEach((ln) => leftLines.push({ text: ln, color: [0.24, 0.28, 0.35] }));
  }

  const rightLines: Array<{ text: string; bold?: boolean; color?: Rgb; uri?: string }> = [];
  rightLines.push({
    text: `Payment: ${formatPaymentMethodLabel(input.paymentMethodName)}`,
    bold: true,
    color: [0.1, 0.12, 0.18],
  });
  rightLines.push({
    text: `Delivery: ${input.shippingMethodName || 'Standard Delivery'}`,
    color: [0.24, 0.28, 0.35],
  });
  if (input.trackingNumber) {
    const trkUri =
      input.trackingUrl || `https://postex.pk/tracking?cn=${encodeURIComponent(input.trackingNumber)}`;
    rightLines.push({
      text: `Tracking #: ${input.trackingNumber}`,
      bold: true,
      color: linkBlue,
      uri: trkUri,
    });
  }

  const trackUrlLines = input.orderTrackUrl ? wrapText(input.orderTrackUrl, 38) : [];
  const rightContentRows = rightLines.length + (input.orderTrackUrl ? 2 + trackUrlLines.length * 0.85 : 0);
  const maxBoxLines = Math.max(leftLines.length, Math.ceil(rightContentRows));
  const boxH = Math.max(92, maxBoxLines * 13 + 34);
  const boxBottom = cardTop - boxH;

  // Draw Left & Right Cards (bounded cleanly: 36..291 and 304..559)
  drawRect(36, boxBottom, 255, boxH, [0.992, 0.994, 0.998], [0.886, 0.91, 0.941], 0.7);
  drawRect(36, cardTop - 22, 255, 22, [0.945, 0.961, 0.976]);
  drawText(46, cardTop - 14.5, 'SHIPPING & CUSTOMER DETAILS', { bold: true, size: 8, color: [0.32, 0.37, 0.45] });

  drawRect(304, boxBottom, 255, boxH, [0.992, 0.994, 0.998], [0.886, 0.91, 0.941], 0.7);
  drawRect(304, cardTop - 22, 255, 22, [0.945, 0.961, 0.976]);
  drawText(314, cardTop - 14.5, 'PAYMENT & LIVE ORDER TRACKING', { bold: true, size: 8, color: [0.32, 0.37, 0.45] });

  let ly = cardTop - 36;
  for (const l of leftLines) {
    drawText(46, ly, l.text, { bold: l.bold, size: 9, color: l.color });
    if (l.uri) addLink(46, ly - 3, 235, 13, l.uri);
    ly -= 13;
  }

  let ry = cardTop - 36;
  for (const r of rightLines) {
    drawText(314, ry, r.text, { bold: r.bold, size: 9, color: r.color });
    if (r.uri) addLink(314, ry - 3, 235, 13, r.uri);
    ry -= 13;
  }

  if (input.orderTrackUrl) {
    ry -= 4;
    // Clickable Pill Button for Order Tracking
    drawRect(314, ry - 6, 152, 20, linkBlue);
    drawText(324, ry, 'TRACK / VIEW ORDER LIVE ->', { bold: true, size: 8, color: [1, 1, 1] });
    addLink(314, ry - 6, 152, 20, input.orderTrackUrl);
    ry -= 17;
    for (const uLine of trackUrlLines) {
      drawText(314, ry, uLine, { size: 7.5, color: linkBlue });
      addLink(314, ry - 2, 235, 10, input.orderTrackUrl);
      ry -= 10;
    }
  }

  y = boxBottom - 14;

  // Customer Note Callout (if provided)
  if (input.orderNote && input.orderNote.trim()) {
    const noteLines = wrapText(input.orderNote, 78);
    const noteH = noteLines.length * 12 + 22;
    ensureSpace(noteH + 8);
    drawRect(36, y - noteH, 523, noteH, [0.937, 0.965, 1], [0.749, 0.859, 0.996], 0.7);
    drawRect(36, y - noteH, 4, noteH, linkBlue);
    drawText(48, y - 13, 'CUSTOMER ORDER NOTE', { bold: true, size: 7.5, color: linkBlue });
    let ny = y - 26;
    for (const nl of noteLines) {
      drawText(48, ny, nl, { size: 9, color: [0.12, 0.25, 0.49] });
      ny -= 12;
    }
    y = y - noteH - 12;
  }

  // Items Table Header
  ensureSpace(40);
  drawRect(36, y - 22, 523, 22, [0.098, 0.118, 0.18]);
  drawText(46, y - 14.5, 'ITEM & VARIATIONS', { bold: true, size: 8, color: [1, 1, 1] });
  drawText(384, y - 14.5, 'QTY', { bold: true, size: 8, color: [1, 1, 1], alignRight: true });
  drawText(462, y - 14.5, 'PRICE', { bold: true, size: 8, color: [1, 1, 1], alignRight: true });
  drawText(549, y - 14.5, 'TOTAL', { bold: true, size: 8, color: [1, 1, 1], alignRight: true });
  y -= 28;

  // Line Items with Real Thumbnails, Variant Pills & Clickable Product Links
  const items = input.items || [];
  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
    const qty = Number(item.quantity ?? 1);
    const unitPrice = Number(item.unit_price ?? item.product?.price ?? 0);
    const lineTotal = Number(item.total ?? unitPrice * qty);
    const variant = getItemVariant(item);

    const pills: string[] = [];
    if (variant.color) pills.push(`Color: ${variant.color}`);
    if (variant.size) pills.push(`Size: ${variant.size}`);
    if (variant.material) pills.push(`Material: ${variant.material}`);
    if (variant.customOption && variant.customValue) {
      pills.push(`${variant.customOption}: ${variant.customValue}`);
    }
    if (pills.length === 0 && variant.summary) {
      pills.push(variant.summary);
    }

    const titleText = item.product?.name || 'Product Item';
    const titleLines = wrapText(titleText, 38);
    const slug = (item.product as { slug?: string } | undefined)?.slug;
    const productUri = slug && baseUrl ? `${baseUrl}/product/${slug}` : undefined;

    const thumbSize = 40;
    const textHeight = titleLines.length * 12.5 + (pills.length > 0 ? 22 : 4);
    const rowH = Math.max(thumbSize + 14, textHeight + 12);
    ensureSpace(rowH + 6);

    const rowBottom = y - rowH;
    if (idx % 2 === 1) {
      drawRect(36, rowBottom, 523, rowH, [0.988, 0.99, 0.995]);
    }
    drawLine(36, rowBottom, 559, rowBottom, 0.5, [0.89, 0.91, 0.94]);

    // Real Product Thumbnail
    const thumbUrl = itemImgUrls[idx];
    const thumbAsset = thumbUrl ? assetMap.get(thumbUrl) : undefined;
    const thumbX = 44;
    const thumbY = y - 7 - thumbSize;
    drawRect(thumbX, thumbY, thumbSize, thumbSize, [1, 1, 1], [0.86, 0.88, 0.92], 0.6);
    if (thumbAsset) {
      drawImageFit(thumbAsset, thumbX + 1.5, thumbY + 1.5, thumbSize - 3, thumbSize - 3);
    } else {
      drawText(thumbX + 10, thumbY + 17, 'ITEM', { bold: true, size: 7.5, color: [0.58, 0.62, 0.69] });
    }
    if (productUri) {
      addLink(thumbX, thumbY, thumbSize, thumbSize, productUri);
    }

    // Product Title (Clickable -> live product URL) & Variant Badges
    let ty = y - 16;
    titleLines.forEach((line, lIdx) => {
      drawText(94, ty, line, {
        bold: true,
        size: 9.5,
        color: productUri ? [0.09, 0.25, 0.58] : [0.09, 0.11, 0.16],
      });
      if (productUri) {
        addLink(94, ty - 3, 240, 12, productUri);
      }
      if (lIdx === 0) {
        drawText(384, ty, String(qty), { bold: true, size: 9.5, color: [0.22, 0.25, 0.32], alignRight: true });
        drawText(462, ty, formatMoney(unitPrice, symbol), { size: 9.5, color: [0.22, 0.25, 0.32], alignRight: true });
        drawText(549, ty, formatMoney(lineTotal, symbol), { bold: true, size: 9.5, color: [0.07, 0.09, 0.15], alignRight: true });
      }
      ty -= 12.5;
    });

    if (pills.length > 0) {
      let px = 94;
      let py = ty - 4;
      for (const pill of pills) {
        const cleanPill = sanitizePdfText(pill);
        const pw = Math.min(245, cleanPill.length * 4.7 + 14);
        if (px + pw > 345) {
          px = 94;
          py -= 16;
        }
        drawRect(px, py - 3, pw, 14, [0.937, 0.961, 1], [0.78, 0.85, 0.96], 0.5);
        drawText(px + 6, py + 1.5, cleanPill, { bold: true, size: 7.5, color: [0.16, 0.31, 0.58] });
        px += pw + 5;
      }
    }

    y = rowBottom;
  }

  // Totals Summary Box
  const hasDiscount = (input.discountAmount ?? 0) > 0;
  const totalsH = hasDiscount ? 98 : 80;
  ensureSpace(totalsH + 62);
  y -= 14;

  const boxX = 330;
  const boxW = 229;
  const totalsBottom = y - totalsH;
  drawRect(boxX, totalsBottom, boxW, totalsH, [0.976, 0.98, 0.988], [0.87, 0.89, 0.93], 0.7);

  let sumY = y - 18;
  drawText(boxX + 14, sumY, 'Subtotal', { size: 9.5, color: [0.35, 0.4, 0.48] });
  drawText(boxX + boxW - 14, sumY, formatMoney(input.subtotal, symbol), { bold: true, size: 9.5, color: [0.12, 0.15, 0.2], alignRight: true });
  sumY -= 17;

  if (hasDiscount) {
    drawText(boxX + 14, sumY, 'Discount', { size: 9.5, color: [0.04, 0.5, 0.3] });
    drawText(boxX + boxW - 14, sumY, `-${formatMoney(input.discountAmount || 0, symbol)}`, {
      bold: true,
      size: 9.5,
      color: [0.04, 0.5, 0.3],
      alignRight: true,
    });
    sumY -= 17;
  }

  drawText(boxX + 14, sumY, 'Shipping', { size: 9.5, color: [0.35, 0.4, 0.48] });
  drawText(
    boxX + boxW - 14,
    sumY,
    input.shippingCost === 0 ? 'FREE' : formatMoney(input.shippingCost, symbol),
    {
      bold: true,
      size: 9.5,
      color: input.shippingCost === 0 ? [0.04, 0.5, 0.3] : [0.12, 0.15, 0.2],
      alignRight: true,
    }
  );

  // Grand Total Highlight Band
  drawRect(boxX, totalsBottom, boxW, 28, [0.098, 0.118, 0.18]);
  drawText(boxX + 14, totalsBottom + 9.5, 'TOTAL PAID / DUE', { bold: true, size: 9.5, color: [1, 1, 1] });
  drawText(boxX + boxW - 14, totalsBottom + 9, formatMoney(input.total, symbol), {
    bold: true,
    size: 12,
    color: [1, 1, 1],
    alignRight: true,
  });

  // Left-side Help / Verification Note aligned with Totals
  if (input.supportPhone || input.supportEmail) {
    drawText(36, y - 16, 'NEED HELP WITH YOUR ORDER?', { bold: true, size: 8, color: [0.42, 0.46, 0.54] });
    let hy = y - 31;
    if (input.supportPhone) {
      drawText(36, hy, `WhatsApp / Phone: ${input.supportPhone}`, { size: 8.5, color: [0.04, 0.45, 0.3] });
      hy -= 13;
    }
    if (input.supportEmail) {
      drawText(36, hy, `Support Email: ${input.supportEmail}`, { size: 8.5, color: linkBlue });
      addLink(36, hy - 3, 220, 12, `mailto:${input.supportEmail}`);
    }
  }

  // Footer
  y = totalsBottom - 26;
  ensureSpace(34);
  drawLine(36, y + 12, 559, y + 12, 0.6, [0.87, 0.89, 0.93]);
  drawText(36, y - 2, `Thank you for shopping with ${storeName}!`, { bold: true, size: 9.5, color: [0.22, 0.26, 0.34] });

  if (input.orderTrackUrl) {
    drawText(455, y - 2, 'Track Order', { bold: true, size: 8.5, color: linkBlue, alignRight: true });
    addLink(398, y - 5, 62, 13, input.orderTrackUrl);
  }
  if (baseUrl) {
    drawText(559, y - 2, 'Visit Store ->', { bold: true, size: 8.5, color: linkBlue, alignRight: true });
    addLink(492, y - 5, 70, 13, baseUrl);
  }

  if (cmds.length > 0) pages.push(cmds);

  // Assemble PDF 1.4 binary objects (safe for embedded JPEG raw bytes!)
  const encoder = new TextEncoder();
  const objPartsList: Uint8Array[][] = [];
  const pushObj = (parts: Array<string | Uint8Array>): number => {
    objPartsList.push(parts.map((p) => (typeof p === 'string' ? encoder.encode(p) : p)));
    return objPartsList.length; // 1-based object number
  };

  // Reserve Obj 1 (Catalog), Obj 2 (Pages), Obj 3 (Helvetica), Obj 4 (Helvetica-Bold)
  objPartsList.push([], [], [], []);

  // Embed loaded JPEG XObjects
  const xObjectEntries: string[] = [];
  for (const asset of allAssets) {
    const objNum = pushObj([
      `<< /Type /XObject /Subtype /Image /Width ${asset.width} /Height ${asset.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${asset.bytes.length} >>\nstream\n`,
      asset.bytes,
      '\nendstream',
    ]);
    xObjectEntries.push(`/${asset.name} ${objNum} 0 R`);
  }
  const xObjDict = xObjectEntries.length > 0 ? ` /XObject << ${xObjectEntries.join(' ')} >>` : '';

  // Pages & Content & Link Annotations
  const pageObjNums: number[] = [];
  pages.forEach((pageCmds, pIdx) => {
    const pageAnnots = annots.filter((a) => a.pageIndex === pIdx);
    const annotNums: number[] = [];
    for (const a of pageAnnots) {
      const aNum = pushObj([
        `<< /Type /Annot /Subtype /Link /Rect [${a.rect.map((n) => n.toFixed(1)).join(' ')}] /Border [0 0 0] /A << /S /URI /URI (${escapePdfUri(a.uri)}) >> >>`,
      ]);
      annotNums.push(aNum);
    }

    const streamStr = pageCmds.join('\n');
    const streamBytes = encoder.encode(streamStr);
    const contentNum = pushObj([
      `<< /Length ${streamBytes.length} >>\nstream\n`,
      streamBytes,
      '\nendstream',
    ]);

    const annotsEntry = annotNums.length > 0 ? ` /Annots [${annotNums.map((n) => `${n} 0 R`).join(' ')}]` : '';
    const pageNum = pushObj([
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xObjDict} >>${annotsEntry} /Contents ${contentNum} 0 R >>`,
    ]);
    pageObjNums.push(pageNum);
  });

  // Fill reserved objects 1..4
  objPartsList[0] = [encoder.encode('<< /Type /Catalog /Pages 2 0 R >>')];
  objPartsList[1] = [encoder.encode(`<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pages.length} >>`)];
  objPartsList[2] = [encoder.encode('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')];
  objPartsList[3] = [encoder.encode('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')];

  // Write final binary byte stream with exact byte xref offsets
  const chunks: Uint8Array[] = [];
  let offset = 0;
  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    offset += bytes.length;
  };

  pushBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xff, 0xff, 0xff, 0xff, 0x0a]));
  const offsets: number[] = [0];

  objPartsList.forEach((parts, idx) => {
    offsets.push(offset);
    pushBytes(encoder.encode(`${idx + 1} 0 obj\n`));
    for (const part of parts) pushBytes(part);
    pushBytes(encoder.encode('\nendobj\n'));
  });

  const xrefOffset = offset;
  pushBytes(encoder.encode(`xref\n0 ${objPartsList.length + 1}\n0000000000 65535 f \n`));
  for (let i = 1; i <= objPartsList.length; i++) {
    pushBytes(encoder.encode(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`));
  }
  pushBytes(encoder.encode(`trailer\n<< /Size ${objPartsList.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`));

  const out = new Uint8Array(offset);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
}

export async function downloadOrderReceiptPdf(input: OrderPdfInput): Promise<void> {
  if (typeof window === 'undefined') return;
  const pdfBytes = await buildOrderReceiptPdfBytes(input);
  const blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const safeStore = sanitizePdfText(input.storeName || 'Order')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-|-$/g, '');
  const safeNum = sanitizePdfText(input.orderNumber || 'Receipt').replace(/[^a-zA-Z0-9_-]+/g, '');
  const filename = `${safeStore || 'Store'}-Order-${safeNum}.pdf`;

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, 1500);
}
