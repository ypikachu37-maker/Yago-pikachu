create schema if not exists extensions;
alter extension btree_gist set schema extensions;

drop policy if exists "Customers can read published reviews" on public.reviews;
drop policy if exists "Customers can read their own reviews" on public.reviews;
create policy "Reviews visible when published or owned"
on public.reviews for select to anon, authenticated
using (published = true or (select auth.uid()) = customer_id);
