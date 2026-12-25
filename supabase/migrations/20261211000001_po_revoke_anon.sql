-- Purchase order tables kept Supabase's default grants to anon. Row-level security already hid every row; this removes the grant too.
revoke all on public.purchase_orders, public.purchase_order_items, public.purchase_order_status_history from anon;
