ALTER TABLE public.report_products
  ADD COLUMN IF NOT EXISTS stripe_test_price_id text,
  ADD COLUMN IF NOT EXISTS stripe_test_product_id text;

COMMENT ON COLUMN public.report_products.stripe_test_price_id IS
  'Stripe Price ID for sandbox/test-mode checkout only; never replaces stripe_price_id.';
COMMENT ON COLUMN public.report_products.stripe_test_product_id IS
  'Stripe Product ID paired with stripe_test_price_id for sandbox/test-mode validation.';
