-- Order coupon & discount tracking.
--
-- Stores the exact discount composition computed server-side at checkout so
-- reporting can attribute coupon usage and automatic volume discounts without
-- re-parsing order notes. Additive + idempotent:
--   orders.discount_code          TEXT            (ensured; older rows stay NULL)
--   orders.coupon_id              UUID            FK → coupons(id) ON DELETE SET NULL
--   orders.coupon_discount_amount NUMERIC(10,2)   NOT NULL DEFAULT 0
--   orders.volume_discount_amount NUMERIC(10,2)   NOT NULL DEFAULT 0
--
-- No data is dropped or rewritten; existing orders keep their totals and show
-- 0 for the split discount columns until new tracked orders arrive.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS discount_code TEXT;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS coupon_id UUID;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS coupon_discount_amount NUMERIC(10,2) NOT NULL DEFAULT 0;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS volume_discount_amount NUMERIC(10,2) NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'orders_coupon_id_fkey'
      AND conrelid = 'public.orders'::regclass
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_coupon_id_fkey
      FOREIGN KEY (coupon_id) REFERENCES public.coupons(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_orders_coupon_id
  ON public.orders (coupon_id)
  WHERE coupon_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_discount_code
  ON public.orders (discount_code)
  WHERE discount_code IS NOT NULL;

COMMENT ON COLUMN public.orders.coupon_id IS
  'Coupon applied at checkout (validated server-side); SET NULL if the coupon is later deleted.';
COMMENT ON COLUMN public.orders.coupon_discount_amount IS
  'Coupon portion of orders.discount_amount, computed server-side at order creation.';
COMMENT ON COLUMN public.orders.volume_discount_amount IS
  'Automatic volume-discount portion of orders.discount_amount, computed server-side at order creation.';
