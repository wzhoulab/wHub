-- revert schema 226
DROP TABLE `users_activity`;

UPDATE config SET conf_value = 225 WHERE conf_name = 'schema';
