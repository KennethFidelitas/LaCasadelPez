-- Completa los datos que "Arma tu Pecera" lee de los productos y animales ya
-- registrados. No cambia la estructura de la base ni borra nada.
--
-- REVISAR ANTES DE EJECUTAR: los tamaños de adulto y los litros mínimos de la
-- tabla `peces` son valores de referencia propuestos; corríjanlos aquí o después
-- desde Inventario > Editar animal.
--
-- Se puede ejecutar más de una vez: lo que ya se llenó desde los formularios
-- de Inventario no se pisa. Los peces y peceras se buscan por SKU; si alguno ya
-- no existe, simplemente se omite.
--
-- Claves que se agregan en `meta`:
--   animals:  water_type ('dulce' | 'salada'), incompatible_with (ids de
--             animals), single_specimen (solo uno de su especie por pecera)
--   products: capacity_liters, water_type (solo kits), min_liters, max_liters
--             (filtros y calentadores), tank_sizes (iluminación)
-- En `dimensions` de una pecera: length = ancho, width = fondo, height = alto.

BEGIN;

-- ─── 1. Peces ────────────────────────────────────────────────────────────────

CREATE TEMP TABLE peces (
  sku TEXT, agua TEXT, solo_uno BOOLEAN, adulto_cm NUMERIC, litros_min INTEGER, no_puede_vivir_con TEXT[]
) ON COMMIT DROP;

INSERT INTO peces VALUES
  -- Agua dulce
  ('AN-1786999846373', 'dulce',  TRUE,   7,  20, '{AN-1786999968193,AN-1787000325316,AN-1787000079551}'),                                     -- Betta: Guppy, Neón Tetra, Pez Ángel
  ('AN-1787000325316', 'dulce',  FALSE,  4,  40, '{AN-1786999846373,AN-1787000079551,AN-1787000681756}'),                                     -- Neón Tetra: Betta, Pez Ángel, Oscar
  ('AN-1786999968193', 'dulce',  FALSE,  5,  40, '{AN-1786999846373,AN-1787000681756}'),                                                      -- Guppy: Betta, Oscar
  ('AN-1787000483426', 'dulce',  FALSE, 20, 120, '{AN-1786999846373,AN-1787000681756,AN-1787000079551}'),                                     -- Pez Dorado: Betta, Oscar, Pez Ángel
  ('AN-1787000079551', 'dulce',  FALSE, 15, 120, '{AN-1787000325316,AN-1786999968193,AN-1787000483426,AN-1786999846373}'),                    -- Pez Ángel: Neón Tetra, Guppy, Pez Dorado, Betta
  ('AN-1787000560237', 'dulce',  FALSE, 40, 300, '{}'),                                                                                       -- Plecostomo
  ('AN-1787000238649', 'dulce',  FALSE,  6,  60, '{AN-1787000681756}'),                                                                       -- Corydoras: Oscar
  ('AN-1787000681756', 'dulce',  FALSE, 30, 250, '{AN-1787000325316,AN-1786999968193,AN-1787000238649,AN-1787000079551,AN-1787000483426}'),   -- Oscar: Neón Tetra, Guppy, Corydoras, Pez Ángel, Pez Dorado
  -- Agua salada
  ('AN-1782672696346', 'salada', FALSE,  8,  80, '{AN-1787001955830,AN-1787002030636}'),                                                      -- Pez Payaso: Doncella Azul, Pez León
  ('AN-1787001955830', 'salada', FALSE,  8, 100, '{AN-1782672696346,AN-1786999003458,AN-1787001706072,AN-1787001878664}'),                    -- Doncella Azul: Pez Payaso, Ángel Marino, Gobio Neón, Chromis Verde
  ('AN-1786999003458', 'salada', FALSE, 20, 300, '{AN-1787001955830}'),                                                                       -- Ángel Marino: Doncella Azul
  ('AN-1786999395189', 'salada', TRUE,  25, 300, '{}'),                                                                                       -- Tang Azul
  ('AN-1787001706072', 'salada', FALSE,  5,  40, '{AN-1787001955830,AN-1787002030636}'),                                                      -- Gobio Neón: Doncella Azul, Pez León
  ('AN-1787001797846', 'salada', FALSE,  8, 120, '{AN-1787002030636}'),                                                                       -- Pez Mandarina: Pez León
  ('AN-1787002030636', 'salada', TRUE,  35, 300, '{AN-1782672696346,AN-1787001706072,AN-1787001797846,AN-1787001878664,AN-1787001955830}'),   -- Pez León: Pez Payaso, Gobio Neón, Pez Mandarina, Chromis Verde, Doncella Azul
  ('AN-1787001878664', 'salada', FALSE,  8, 100, '{AN-1787002030636,AN-1787001955830}');                                                      -- Chromis Verde: Pez León, Doncella Azul

UPDATE animals a SET
  -- Sin tipo de agua en `meta`, el animal no se ha guardado con el formulario
  -- nuevo: se corrigen también los tamaños de prueba que tenía (ej. 8 cm / 20 L).
  max_size      = CASE WHEN a.meta ? 'water_type' THEN COALESCE(a.max_size, p.adulto_cm) ELSE p.adulto_cm END,
  min_tank_size = CASE WHEN a.meta ? 'water_type' THEN COALESCE(a.min_tank_size, p.litros_min) ELSE p.litros_min END,
  meta = jsonb_build_object(
    'water_type', p.agua,
    'single_specimen', p.solo_uno,
    'incompatible_with', COALESCE(
      (SELECT jsonb_agg(otro.id ORDER BY otro.name) FROM animals otro WHERE otro.sku = ANY (p.no_puede_vivir_con)),
      '[]'::jsonb
    )
  ) || COALESCE(a.meta, '{}'::jsonb)
FROM peces p
WHERE a.sku = p.sku;

-- ─── 2. Peceras del catálogo ─────────────────────────────────────────────────

UPDATE products p SET
  meta       = jsonb_build_object('capacity_liters', d.litros) || COALESCE(p.meta, '{}'::jsonb),
  dimensions = COALESCE(p.dimensions, jsonb_build_object('length', d.ancho, 'width', d.fondo, 'height', d.alto))
FROM (VALUES
  ('PR-1787009973760',  20,  40, 25, 25), -- Nano 20L
  ('PR-1787010123463',  60,  60, 35, 35), -- Estándar 60L
  ('PR-1787010446163', 120,  90, 40, 40), -- Mediana 120L
  ('PR-1787010707597', 200, 120, 50, 40), -- Grande 200L
  ('PR-1787010878831', 300, 150, 60, 45)  -- XL 300L
) AS d (sku, litros, ancho, fondo, alto)
WHERE p.sku = d.sku;

-- ─── 3. Kits ─────────────────────────────────────────────────────────────────
-- Los 4 kits que hoy están escritos en el código pasan a ser productos.
-- Entran con 0 unidades (se ven "Agotado"): la cantidad real se registra desde
-- Inventario > Ajustar stock. El costo también queda pendiente.

INSERT INTO categories (name, slug, description, type)
VALUES ('Kits', 'kits', 'Peceras completas listas para montar', 'product')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO products (name, slug, sku, description, price, category_id, is_active, is_featured, dimensions, meta)
SELECT k.name, k.slug, k.sku, k.description, k.price, c.id, TRUE, FALSE,
       jsonb_build_object('length', k.ancho, 'width', k.fondo, 'height', k.alto),
       jsonb_build_object('capacity_liters', k.litros, 'water_type', k.agua)
FROM (VALUES
  ('Starter Agua Dulce', 'kit-starter-agua-dulce', 'KIT-STARTER-60',
   'Kit completo para comenzar en el hobby. Incluye: pecera 60L, filtro interno, luz LED básica, calentador 150W, sustrato natural y tapa.',
   85000, 60, 'dulce', 60, 35, 35),
  ('Planted Tank 120L', 'kit-planted-tank-120', 'KIT-PLANTED-120',
   'Configuración para acuarios plantados densos con CO₂. Incluye: pecera 120L, filtro externo M, LED Planted Plus, kit CO₂, sustrato plantado y calentador 150W.',
   185000, 120, 'dulce', 90, 40, 40),
  ('Reef Starter 200L', 'kit-reef-starter-200', 'KIT-REEF-200',
   'Todo lo necesario para un arrecife con corales blandos. Incluye: pecera 200L, sump, LED Reef Pro, arena marina, skimmer, bomba de movimiento y tapa.',
   320000, 200, 'salada', 120, 50, 40),
  ('Pecera Dorada 80L', 'kit-pecera-dorada-80', 'KIT-DORADA-80',
   'Ideal para peces dorados o cíclidos. Incluye: pecera 80L, filtro externo M, luz LED full spectrum, sustrato natural, tapa y termómetro.',
   95000, 80, 'dulce', 75, 35, 35)
) AS k (name, slug, sku, description, price, litros, agua, ancho, fondo, alto)
JOIN categories c ON c.slug = 'kits'
ON CONFLICT DO NOTHING;

INSERT INTO inventory (product_id, quantity, location, low_stock_threshold)
SELECT p.id, 0, 'Bodega A', 1
FROM products p
WHERE p.sku IN ('KIT-STARTER-60', 'KIT-PLANTED-120', 'KIT-REEF-200', 'KIT-DORADA-80')
  AND NOT EXISTS (SELECT 1 FROM inventory i WHERE i.product_id = p.id);

COMMIT;

-- ─── Comprobación: qué queda sin completar ───────────────────────────────────
-- Estos se llenan a mano desde Inventario. Un pez sin tipo de agua no aparece en
-- Arma tu Pecera; una pecera sin litros no se puede elegir.

SELECT 'animal' AS tipo, a.name, 'tipo de agua' AS falta
FROM animals a
WHERE a.is_active AND NOT (COALESCE(a.meta, '{}'::jsonb) ? 'water_type')
UNION ALL
SELECT 'producto', p.name,
  CASE
    WHEN c.slug IN ('acuarios', 'kits') THEN 'capacidad en litros'
    WHEN c.slug = 'iluminacion' THEN 'tamaños de pecera'
    ELSE 'litros desde / hasta'
  END
FROM products p
JOIN categories c ON c.id = p.category_id
WHERE p.is_active AND (
  (c.slug IN ('acuarios', 'kits') AND NOT (COALESCE(p.meta, '{}'::jsonb) ? 'capacity_liters'))
  OR (c.slug IN ('filtros', 'calentadores') AND NOT (COALESCE(p.meta, '{}'::jsonb) ?| ARRAY['min_liters', 'max_liters']))
  OR (c.slug = 'iluminacion' AND NOT (COALESCE(p.meta, '{}'::jsonb) ? 'tank_sizes'))
)
ORDER BY tipo, name;
