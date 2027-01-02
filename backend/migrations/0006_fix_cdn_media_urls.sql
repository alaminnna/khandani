-- Rewrite legacy broken api.khandanifood.{bd,com} media URLs to live CDN proxy https://cdn.khandanifood.bd
-- Idempotent and safe to re-run.

UPDATE media
SET url = REPLACE(REPLACE(url, 'https://api.khandanifood.bd', 'https://cdn.khandanifood.bd'), 'http://api.khandanifood.bd', 'https://cdn.khandanifood.bd')
WHERE url LIKE '%api.khandanifood.bd%';

UPDATE media
SET url = REPLACE(REPLACE(url, 'https://api.khandanifood.com', 'https://cdn.khandanifood.bd'), 'http://api.khandanifood.com', 'https://cdn.khandanifood.bd')
WHERE url LIKE '%api.khandanifood.com%';

UPDATE products
SET images_json = REPLACE(REPLACE(CAST(images_json AS CHAR), 'https://api.khandanifood.bd', 'https://cdn.khandanifood.bd'), 'https://api.khandanifood.com', 'https://cdn.khandanifood.bd')
WHERE CAST(images_json AS CHAR) LIKE '%api.khandanifood.%';

UPDATE product_variants
SET image = REPLACE(REPLACE(image, 'https://api.khandanifood.bd', 'https://cdn.khandanifood.bd'), 'https://api.khandanifood.com', 'https://cdn.khandanifood.bd')
WHERE image LIKE '%api.khandanifood.%';

UPDATE categories
SET image = REPLACE(REPLACE(image, 'https://api.khandanifood.bd', 'https://cdn.khandanifood.bd'), 'https://api.khandanifood.com', 'https://cdn.khandanifood.bd')
WHERE image LIKE '%api.khandanifood.%';

UPDATE hero_slides
SET image = REPLACE(REPLACE(image, 'https://api.khandanifood.bd', 'https://cdn.khandanifood.bd'), 'https://api.khandanifood.com', 'https://cdn.khandanifood.bd')
WHERE image LIKE '%api.khandanifood.%';

UPDATE media SET url = REPLACE(url, '/api/v1/media/images/', '/api/v1/media/') WHERE url LIKE '%/api/v1/media/images/%';
UPDATE products SET images_json = REPLACE(CAST(images_json AS CHAR), '/api/v1/media/images/', '/api/v1/media/') WHERE CAST(images_json AS CHAR) LIKE '%/api/v1/media/images/%';
UPDATE product_variants SET image = REPLACE(image, '/api/v1/media/images/', '/api/v1/media/') WHERE image LIKE '%/api/v1/media/images/%';
UPDATE categories SET image = REPLACE(image, '/api/v1/media/images/', '/api/v1/media/') WHERE image LIKE '%/api/v1/media/images/%';
UPDATE hero_slides SET image = REPLACE(image, '/api/v1/media/images/', '/api/v1/media/') WHERE image LIKE '%/api/v1/media/images/%';
