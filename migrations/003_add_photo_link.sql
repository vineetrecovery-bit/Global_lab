-- Admin-only source link for a certificate photo. Adds the column if absent.

SET SESSION group_concat_max_len = 8192;

SET @additions = (
  SELECT GROUP_CONCAT(
    CONCAT('ADD COLUMN `', `wanted`.`name`, '` ', `wanted`.`type`, ' NULL')
    ORDER BY `wanted`.`position` SEPARATOR ', '
  )
  FROM (
  SELECT 'photo_link' AS `name`, 'VARCHAR(2048)' AS `type`, 1 AS `position`
  ) AS `wanted`
  WHERE NOT EXISTS (
    SELECT 1 FROM `INFORMATION_SCHEMA`.`COLUMNS` AS `existing`
    WHERE `existing`.`TABLE_SCHEMA` = DATABASE()
      AND `existing`.`TABLE_NAME` = 'certificates'
      AND LOWER(`existing`.`COLUMN_NAME`) = LOWER(`wanted`.`name`)
  )
);

SET @statement = IF(@additions IS NULL, 'DO 0', CONCAT('ALTER TABLE `certificates` ', @additions));

PREPARE `add_columns` FROM @statement;

EXECUTE `add_columns`;

DEALLOCATE PREPARE `add_columns`;
