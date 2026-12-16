/**
 * Shareable cart — token codec + shape validation (SSOT).
 *
 * A shared cart link carries only the *identity* of what was picked:
 *   product id + variant id + modifier ids + quantity
 * Never prices, never customer data. Prices/stock are re-read from the DB when
 * the link is opened (`/api/cart/restore`), so a shared link can never lock in
 * an old price or oversell a sold-out variant.
 *
 * Wire format: base64url(compact binary) → `/cart?share=<token>`
 *   byte 0        : format version (1)
 *   varint        : line count
 *   per line      : product id, variant id (or null tag), modifier ids, qty
 *   id encoding   : UUID → 1 tag byte + 16 raw bytes (22 chars base64url instead
 *                   of 36 chars of hex text), otherwise tag + length + UTF-8.
 * This keeps multi-item / multi-variant cart links ~2.5–3× shorter and faster
 * to parse than the legacy base64url(JSON) tokens, which are still accepted
 * on decode so already-shared links never break.
 */

import { asShareId, decodeSharePayload } from '@/lib/share/token';

export const SHARED_CART_VERSION = 1;
export const MAX_SHARED_CART_LINES = 50;
export const MAX_SHARED_LINE_QTY = 99;

const MAX_COMPACT_TOKEN_CHARS = 8_000;
const TAG_UUID = 0;
const TAG_STRING = 1;
const TAG_NULL = 2;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Tiny LEB128 unsigned varint writer. */
function writeVarint(out: number[], value: number): void {
  let n = Math.max(0, Math.floor(value));
  while (n >= 0x80) {
    out.push((n & 0x7f) | 0x80);
    n = Math.floor(n / 128);
  }
  out.push(n);
}

function uuidToBytes(uuid: string): number[] {
  const hex = uuid.replace(/-/g, '').toLowerCase();
  const bytes: number[] = [];
  for (let i = 0; i < 32; i += 2) bytes.push(parseInt(hex.slice(i, i + 2), 16));
  return bytes;
}

function bytesToUuid(bytes: number[], offset: number): string {
  const hex: string[] = [];
  for (let i = 0; i < 16; i++) hex.push((bytes[offset + i] & 0xff).toString(16).padStart(2, '0'));
  const h = hex.join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function writeId(out: number[], id: string): void {
  if (UUID_RE.test(id)) {
    out.push(TAG_UUID);
    out.push(...uuidToBytes(id));
    return;
  }
  const utf8 = Array.from(Buffer.from(id, 'utf8'));
  out.push(TAG_STRING);
  writeVarint(out, utf8.length);
  out.push(...utf8);
}

class CompactReader {
  private pos = 0;
  constructor(private readonly bytes: number[]) {}

  private readByte(): number | null {
    if (this.pos >= this.bytes.length) return null;
    return this.bytes[this.pos++];
  }

  readVarint(): number | null {
    let result = 0;
    let shift = 1;
    for (let i = 0; i < 6; i++) {
      const b = this.readByte();
      if (b === null) return null;
      result += (b & 0x7f) * shift;
      if ((b & 0x80) === 0) return result;
      shift *= 128;
    }
    return null;
  }

  readId(allowNull: boolean): string | null {
    const tag = this.readByte();
    if (tag === null) return null;
    if (tag === TAG_NULL) return allowNull ? '' : null;
    if (tag === TAG_UUID) {
      if (this.pos + 16 > this.bytes.length) return null;
      const uuid = bytesToUuid(this.bytes, this.pos);
      this.pos += 16;
      return uuid;
    }
    if (tag === TAG_STRING) {
      const len = this.readVarint();
      if (len === null || len < 1 || this.pos + len > this.bytes.length) return null;
      const slice = this.bytes.slice(this.pos, this.pos + len);
      this.pos += len;
      return Buffer.from(slice).toString('utf8');
    }
    return null;
  }

  atEnd(): boolean {
    return this.pos >= this.bytes.length;
  }
}

function encodeCompactCartToken(lines: SharedCartLine[]): string {
  const out: number[] = [SHARED_CART_VERSION];
  writeVarint(out, lines.length);
  for (const line of lines) {
    writeId(out, line.product_id);
    if (line.variant_id) writeId(out, line.variant_id);
    else out.push(TAG_NULL);
    writeVarint(out, line.modifier_ids.length);
    for (const m of line.modifier_ids) writeId(out, m);
    writeVarint(out, line.quantity);
  }
  return Buffer.from(out).toString('base64url');
}

function decodeCompactCartToken(token: string): SharedCartLine[] | null {
  if (!token || token.length > MAX_COMPACT_TOKEN_CHARS) return null;
  let bytes: number[];
  try {
    bytes = Array.from(Buffer.from(token, 'base64url'));
  } catch {
    return null;
  }
  if (bytes.length < 2 || bytes[0] !== SHARED_CART_VERSION) return null;

  const r = new CompactReader(bytes.slice(1));
  const count = r.readVarint();
  if (count === null || count < 1 || count > MAX_SHARED_CART_LINES) return null;

  const lines: SharedCartLine[] = [];
  for (let i = 0; i < count; i++) {
    const productId = r.readId(false);
    if (!productId) return null;
    const variantRaw = r.readId(true);
    if (variantRaw === null) return null; // malformed tag/truncated
    const variantId = variantRaw === '' ? null : variantRaw;
    const modifierCount = r.readVarint();
    if (modifierCount === null || modifierCount > 32) return null;
    const modifierIds: string[] = [];
    for (let m = 0; m < modifierCount; m++) {
      const modId = r.readId(false);
      if (!modId) return null;
      modifierIds.push(modId);
    }
    const quantity = r.readVarint();
    if (quantity === null || quantity < 1) return null;
    lines.push({ product_id: productId, variant_id: variantId, modifier_ids: modifierIds, quantity });
  }

  if (!r.atEnd()) return null;
  return lines;
}

export interface SharedCartLine {
  product_id: string;
  variant_id: string | null;
  modifier_ids: string[];
  quantity: number;
}

/** Id validation lives in `lib/share/token.ts` (one rule for every share link). */
const asString = asShareId;

function clampQty(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(MAX_SHARED_LINE_QTY, Math.floor(n)));
}

/**
 * Validates untrusted input (link payload or request body) into clean lines.
 * Invalid lines are dropped instead of failing the whole cart; duplicate lines
 * (same product/variant/modifiers) are merged so the cart can never show the
 * same thing twice.
 */
export function sanitizeSharedCartLines(input: unknown): SharedCartLine[] {
  if (!Array.isArray(input)) return [];

  const merged = new Map<string, SharedCartLine>();

  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const row = raw as Record<string, unknown>;

    const productId = asString(row.product_id ?? row.productId);
    if (!productId) continue;

    const variantId = asString(row.variant_id ?? row.variantId);

    const rawModifiers = row.modifier_ids ?? row.modifierIds;
    const modifierIds = Array.isArray(rawModifiers)
      ? Array.from(
          new Set(
            rawModifiers
              .map((m) => asString(m))
              .filter((m): m is string => Boolean(m))
          )
        ).sort()
      : [];

    const quantity = clampQty(row.quantity ?? row.qty);
    const key = `${productId}|${variantId ?? ''}|${modifierIds.join(',')}`;

    const existing = merged.get(key);
    if (existing) {
      existing.quantity = Math.min(MAX_SHARED_LINE_QTY, existing.quantity + quantity);
    } else if (merged.size < MAX_SHARED_CART_LINES) {
      merged.set(key, { product_id: productId, variant_id: variantId, modifier_ids: modifierIds, quantity });
    }
  }

  return [...merged.values()];
}

/** Encodes validated lines into a URL-safe, compact token. */
export function encodeSharedCartToken(lines: SharedCartLine[]): string {
  const clean = sanitizeSharedCartLines(lines);
  return encodeCompactCartToken(clean);
}

/**
 * Decodes + sanitises a token. Returns `[]` for anything malformed — callers
 * must treat an empty result as "this link has nothing usable".
 * Legacy base64url(JSON) tokens (already-shared links) still decode.
 */
export function decodeSharedCartToken(token: string): SharedCartLine[] {
  const raw = typeof token === 'string' ? token.trim() : '';
  if (!raw) return [];

  // Legacy base64url(JSON) tokens start with base64url('{"') === 'eyJ'.
  if (raw.startsWith('eyJ')) {
    const parsed = decodeSharePayload<{ v?: unknown; l?: unknown }>(raw);
    if (parsed) return sanitizeSharedCartLines(parsed.l);
  }

  const compact = decodeCompactCartToken(raw);
  if (compact) return sanitizeSharedCartLines(compact);
  return [];
}
