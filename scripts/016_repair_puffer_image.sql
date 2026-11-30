-- Restore the existing URL only if it is still split into the audited fragments.
UPDATE public.animals
SET images = ARRAY['https://media-cldnry.s-nbcnews.com/image/upload/t_fit-760w,f_auto,q_auto:best/rockcms/2023-12/pez-globo-04e3d9.jpg']::text[],
    updated_at = now()
WHERE slug = 'pez-globo-1782163994169'
  AND images = ARRAY[
    'https://media-cldnry.s-nbcnews.com/image/upload/t_fit-760w',
    'f_auto',
    'q_auto:best/rockcms/2023-12/pez-globo-04e3d9.jpg'
  ]::text[];
