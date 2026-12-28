import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { repriceItemsFromDb, validateOrderQuantities } from '../../lib/services/orders/priceCalc.ts';
import { sanitizeHtml } from '../../lib/security/sanitizeHtml.ts';
import { hashPassword, verifyPassword, needsPasswordRehash } from '../../lib/utils/customer-auth.ts';
import { validateUploadedFile } from '../../lib/security/uploadGuard.ts';

test('Attack #7: blocks client price tampering (Rs. 1 -> real DB price)', () => {
  const dbMap = new Map([
    [
      'prod-1',
      {
        id: 'prod-1',
        name: 'Winter Tracksuit',
        price: 2500,
        product_variants: [{ id: 'var-1', price: 2800 }],
      },
    ],
  ]);

  const tamperedCart = [
    {
      product: { id: 'prod-1', name: 'Winter Tracksuit', price: 1 },
      selected_variant: { id: 'var-1', price: 1 },
      quantity: 2,
      unit_price: 1,
      total: 2,
    },
  ];

  const { pricedItems, subtotal, itemCount } = repriceItemsFromDb(tamperedCart, dbMap);
  assert.equal(itemCount, 2);
  assert.equal(pricedItems[0].unit_price, 2800);
  assert.equal(pricedItems[0].total, 5600);
  assert.equal(subtotal, 5600);
});

test('Attack #10: rejects negative, zero, fractional, and oversized quantities', () => {
  for (const badQty of [-1, 0, 1.5, NaN, 101]) {
    assert.throws(
      () => validateOrderQuantities([{ product: { id: 'p1' }, quantity: badQty }]),
      /Invalid item quantity/
    );
  }
  assert.doesNotThrow(() => validateOrderQuantities([{ product: { id: 'p1' }, quantity: 3 }]));
});

test('Attack #1: strips script tags, event handlers, and javascript: URIs', () => {
  const dirty = '<p>Hello</p><script>alert(1)</script><img src=x onerror="alert(2)"><a href="javascript:alert(3)">Click</a>';
  const clean = sanitizeHtml(dirty);
  assert.ok(clean.includes('<p>Hello</p>'));
  assert.ok(!clean.includes('<script'));
  assert.ok(!clean.toLowerCase().includes('onerror'));
  assert.ok(!clean.toLowerCase().includes('javascript:'));
});

test('Item #10: hashes passwords with memory-hard scrypt and supports legacy PBKDF2 rehash', () => {
  const newHash = hashPassword('MyStr0ngPass!');
  assert.ok(newHash.startsWith('scrypt:'));
  assert.equal(verifyPassword('MyStr0ngPass!', newHash), true);
  assert.equal(verifyPassword('WrongPass', newHash), false);
  assert.equal(needsPasswordRehash(newHash), false);

  // Legacy PBKDF2 hash compatibility
  const salt = '0123456789abcdef0123456789abcdef';
  const legacyDigest = crypto.pbkdf2Sync('LegacyPass1', salt, 1000, 64, 'sha512').toString('hex');
  const legacyHash = `${salt}:${legacyDigest}`;
  assert.equal(verifyPassword('LegacyPass1', legacyHash), true);
  assert.equal(verifyPassword('Wrong', legacyHash), false);
  assert.equal(needsPasswordRehash(legacyHash), true);
});

test('Attack #14: blocks selfie.jpg.php, svg, and spoofed files; accepts real PNG/JPEG/WebP', () => {
  const phpPayload = Buffer.from('<?php system($_GET["c"]); ?>');
  assert.equal(validateUploadedFile('selfie.jpg.php', phpPayload).ok, false);
  assert.equal(validateUploadedFile('selfie.php.jpg', phpPayload).ok, false);
  assert.equal(validateUploadedFile('fake.jpg', phpPayload).ok, false);
  assert.equal(validateUploadedFile('xss.svg', Buffer.from('<svg onload=alert(1)>')).ok, false);

  const realPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  const res = validateUploadedFile('photo.png', realPng);
  assert.equal(res.ok, true);
  assert.equal(res.kind, 'image');
  assert.equal(res.detectedExt, 'png');
});
