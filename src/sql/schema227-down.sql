-- revert schema 227
DROP TABLE `personal_plans`;

UPDATE config SET conf_value = 226 WHERE conf_name = 'schema';
