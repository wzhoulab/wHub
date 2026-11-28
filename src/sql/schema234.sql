-- schema 234
-- Normalize Lab Notebook Category/Status colors to wHub Palette v1.
-- One-time deterministic CIE76 nearest-color data migration. Not structural.
--
-- Palette order is row-major: 4 tones (Soft, Medium, Strong, Deep) x 10 columns.
-- Historical snapshot kept here only for the versioned migration; runtime
-- authority remains LabNotebookClassification::PALETTE.

CREATE TEMPORARY TABLE wzh_palette_lab (
  idx int unsigned NOT NULL PRIMARY KEY,
  hex char(6) NOT NULL,
  l double NOT NULL,
  a double NOT NULL,
  b double NOT NULL
);

INSERT INTO wzh_palette_lab (idx, hex, l, a, b) VALUES
(1,'a3a3a3',66.9949321253,-0.0000119246,0.0000047698),
(2,'e28383',64.9974307749,36.4262947294,15.9790388953),
(3,'e5a070',71.5367119269,20.3357875338,35.1840128627),
(4,'dbbd68',77.5533790592,0.1420143673,46.5019594108),
(5,'91bc72',71.6907259581,-27.6349185666,32.8928740757),
(6,'6eb49b',68.2574202638,-27.8695259080,5.8441233597),
(7,'70b6c6',70.1586783938,-17.8371981937,-15.0114229788),
(8,'83a9d6',68.0606492862,-1.6360506941,-26.9142934344),
(9,'ab94cd',65.1570028305,19.8211541075,-26.1406276814),
(10,'ce91b3',66.9979825659,28.2046908223,-8.4849968754),
(11,'808080',53.5850157717,-0.0000099978,0.0000039991),
(12,'d65b5b',54.5930142986,48.4282873581,24.5380989275),
(13,'db8247',62.9142736923,29.2785788167,45.7692486137),
(14,'c9a03b',67.9301243023,4.7882445493,56.0781276654),
(15,'6eaa49',63.7904071561,-36.8954394196,43.2391895499),
(16,'449e80',59.1952877493,-34.3242521606,7.6700122465),
(17,'429eb4',60.6975888815,-20.3372570148,-19.5043049776),
(18,'5689c3',55.8950481426,0.0066736319,-35.3453622259),
(19,'9174b7',53.9520883133,24.9928206343,-31.2146160868),
(20,'bf6b9d',56.1161471744,39.9711111766,-12.4048651686),
(21,'606060',40.7305499200,-0.0000081509,0.0000032604),
(22,'bf4040',45.7936875057,50.7585578954,28.4134182918),
(23,'c4692d',54.0605779852,31.8630212523,48.0244073452),
(24,'ad8524',57.8357967173,6.0724642518,54.3700511744),
(25,'528b35',52.4150084730,-34.9560709195,39.2989065542),
(26,'298267',48.7783764127,-33.0409509741,7.0498671802),
(27,'277f96',49.2654021579,-17.7064938519,-19.8217999010),
(28,'376ba8',44.4520768855,2.8496209589,-37.8538322292),
(29,'75569b',42.4665400901,27.3572310747,-32.9962216219),
(30,'a94c82',45.9307942967,44.5288257741,-12.0605015790),
(31,'383838',23.5208599174,-0.0000056783,0.0000022713),
(32,'923030',34.8832900764,41.2029915144,22.8513167864),
(33,'914a20',39.6196626347,26.7349172419,37.3143065461),
(34,'82631b',43.8717273137,5.1484265595,43.0881911564),
(35,'386428',38.0354327503,-27.7017567935,28.9026045795),
(36,'1c5e4b',35.5173710227,-25.7651164282,4.9063662266),
(37,'1b5c70',36.0925036458,-12.9509879926,-17.2307618103),
(38,'294e7c',32.6451932478,2.6210187257,-30.0168205098),
(39,'563b76',30.4347380309,24.9356250693,-29.5376887024),
(40,'79355e',32.7450849026,34.8681370697,-10.3058871669);

CREATE TEMPORARY TABLE wzh_color_lab (
  hex char(6) NOT NULL PRIMARY KEY,
  l double NOT NULL,
  a double NOT NULL,
  b double NOT NULL
);

INSERT INTO wzh_color_lab (hex, l, a, b)
SELECT hex,
       116 * fy - 16 AS l,
       500 * (fx - fy) AS a,
       200 * (fy - fz) AS b
FROM (
  SELECT hex,
         IF(x > 0.008856, POW(x, 1 / 3), 7.787 * x + 16 / 116) AS fx,
         IF(y > 0.008856, POW(y, 1 / 3), 7.787 * y + 16 / 116) AS fy,
         IF(z > 0.008856, POW(z, 1 / 3), 7.787 * z + 16 / 116) AS fz
  FROM (
    SELECT hex,
           ((rl * 0.4124564) + (gl * 0.3575761) + (bl * 0.1804375)) / 0.95047 AS x,
           (rl * 0.2126729) + (gl * 0.7151522) + (bl * 0.0721750) AS y,
           ((rl * 0.0193339) + (gl * 0.1191920) + (bl * 0.9503041)) / 1.08883 AS z
    FROM (
      SELECT hex,
             IF(r > 0.04045, POW((r + 0.055) / 1.055, 2.4), r / 12.92) AS rl,
             IF(g > 0.04045, POW((g + 0.055) / 1.055, 2.4), g / 12.92) AS gl,
             IF(b > 0.04045, POW((b + 0.055) / 1.055, 2.4), b / 12.92) AS bl
      FROM (
        SELECT hex,
               CONV(SUBSTR(hex, 1, 2), 16, 10) / 255 AS r,
               CONV(SUBSTR(hex, 3, 2), 16, 10) / 255 AS g,
               CONV(SUBSTR(hex, 5, 2), 16, 10) / 255 AS b
        FROM (
          SELECT DISTINCT LOWER(REPLACE(color, '#', '')) AS hex
          FROM (
            SELECT color FROM experiments_categories
            UNION ALL
            SELECT color FROM experiments_status
          ) AS raw_colors
          WHERE LOWER(REPLACE(color, '#', '')) REGEXP '^[0-9a-f]{6}$'
        ) AS valid_colors
      ) AS rgb_channels
    ) AS linear_channels
  ) AS xyz
) AS lab_channels;

CREATE TEMPORARY TABLE wzh_color_map (
  old_hex char(6) NOT NULL PRIMARY KEY,
  new_hex char(6) NOT NULL
);

INSERT INTO wzh_color_map (old_hex, new_hex)
SELECT old_hex, new_hex
FROM (
  SELECT colors.hex AS old_hex,
         palette.hex AS new_hex,
         ROW_NUMBER() OVER (
           PARTITION BY colors.hex
           ORDER BY POW(colors.l - palette.l, 2)
                  + POW(colors.a - palette.a, 2)
                  + POW(colors.b - palette.b, 2),
                    palette.idx
         ) AS rn
  FROM wzh_color_lab AS colors
  CROSS JOIN wzh_palette_lab AS palette
) AS ranked
WHERE rn = 1;

UPDATE experiments_categories AS definitions
INNER JOIN wzh_color_map AS mapping
  ON LOWER(REPLACE(definitions.color, '#', '')) = mapping.old_hex
SET definitions.color = mapping.new_hex;

UPDATE experiments_status AS definitions
INNER JOIN wzh_color_map AS mapping
  ON LOWER(REPLACE(definitions.color, '#', '')) = mapping.old_hex
SET definitions.color = mapping.new_hex;

DROP TEMPORARY TABLE wzh_color_map;
DROP TEMPORARY TABLE wzh_color_lab;
DROP TEMPORARY TABLE wzh_palette_lab;
