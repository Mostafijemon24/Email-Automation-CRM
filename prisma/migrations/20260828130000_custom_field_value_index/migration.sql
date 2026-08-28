-- Lookup custom field values by field + value without a full table scan.
CREATE INDEX IF NOT EXISTS "custom_field_values_custom_field_id_value_idx"
  ON "custom_field_values"("custom_field_id", "value");
