-- Limit uploaded catalog images to 3 MiB in Supabase Storage.
update storage.buckets
set file_size_limit = 3145728
where id = 'catalog-item-images';
