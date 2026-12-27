-- The cashier now enters the discount as a percentage in the cart, and Settings no
-- longer has a maximum. checkout_sale still checks max_discount_percent, so a lower
-- value saved earlier would reject sales with no way to change it in the app.
-- Existing sales are not changed. Running this again does nothing.
update public.business_settings set max_discount_percent = 100 where max_discount_percent < 100;
