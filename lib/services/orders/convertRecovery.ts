import { CartItem, Order } from '@/lib/types';
import { createOrder } from './create';
import { validateCartItemsStock } from './stockCheck';
import { formatPaymentMethodLabel } from '@/lib/utils/paymentMethodLabel';

export interface RecoveryOrderInput {
  customerName?: string | null;
  customerPhone?: string | null;
  customerEmail?: string | null;
  items: CartItem[];
  shippingCost?: number;
  shippingMethodName?: string | null;
  address1?: string | null;
  address2?: string | null;
  city?: string | null;
  postalCode?: string | null;
  paymentMethod?: string | null;
  sourceLabel: string;
}

export async function convertRecoveryItemsToOrder(
  input: RecoveryOrderInput
): Promise<{ order: Order; skippedItems: string[] }> {
  const rawItems = Array.isArray(input.items) ? input.items : [];
  const { availableItems, issues } = await validateCartItemsStock(rawItems);

  if (availableItems.length === 0) {
    throw new Error('All items in this cart are currently out of stock.');
  }

  const subtotal = availableItems.reduce((sum, it) => {
    const unit = Number(
      it.unit_price ??
        (it as unknown as { price?: number }).price ??
        it.product?.price ??
        0
    );
    return sum + Number(it.total ?? unit * (it.quantity || 1));
  }, 0);

  const shippingCost = Number(input.shippingCost ?? 0);
  const total = Math.max(0, subtotal + shippingCost);
  const skippedItems = issues
    .filter((i) => i.available === 0)
    .map((i) => (i.size ? `${i.productName} (${i.size})` : i.productName));

  const noteParts = [
    input.address1 ? `Address: ${input.address1}` : '',
    input.address2 ? `Apt/Suite: ${input.address2}` : '',
    input.city ? `City: ${input.city}` : '',
    input.customerPhone ? `Phone: ${input.customerPhone}` : '',
    `Payment Method: ${formatPaymentMethodLabel(input.paymentMethod)}`,
    input.sourceLabel,
    skippedItems.length > 0 ? `Skipped Out-of-Stock: ${skippedItems.join(', ')}` : '',
  ].filter(Boolean);

  const order = await createOrder({
    customerName: input.customerName || 'Customer',
    customerPhone: input.customerPhone || '',
    customerEmail: input.customerEmail || undefined,
    items: availableItems,
    subtotal,
    total,
    shippingCost,
    shippingMethodName: input.shippingMethodName || 'Standard Delivery',
    shippingAddress: {
      name: input.customerName || 'Customer',
      phone: input.customerPhone || '',
      email: input.customerEmail || undefined,
      address1: input.address1 || undefined,
      address2: input.address2 || undefined,
      city: input.city || undefined,
      postalCode: input.postalCode || undefined,
      country: 'Pakistan',
      paymentMethod: formatPaymentMethodLabel(input.paymentMethod),
    },
    notes: noteParts.join('\n'),
    skipSecurity: true,
  });

  return { order, skippedItems };
}
