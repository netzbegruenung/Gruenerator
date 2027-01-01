/**
 * Type definitions for Chat Memory Service
 */

/**
 * Recent form value record
 */
export interface RecentValue {
  id: string;
  user_id: string | null;
  field_type: string;
  field_value: string;
  form_name: string | null;
  created_at: Date;
}

/**
 * Field type with usage statistics
 */
export interface FieldTypeWithCount {
  field_type: string;
  value_count: number;
  last_used: Date;
}
