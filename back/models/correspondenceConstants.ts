/**
 * Correspondence Constants — Shared enum arrays for the correspondence domain.
 *
 * Every enum is declared as an `as const` array and wrapped with `enums(...)`
 * (following the `request_status_array` / `request_status_emums` convention) so
 * model validators and utilities can share the exact same allowed values.
 */
import { enums } from "lesan";

export const correspondence_direction_array = [
  "incoming",
  "outgoing",
  "internal",
] as const;
export const correspondence_direction_emums = enums(
  correspondence_direction_array,
);

export const correspondence_type_array = [
  "letter",
  "memorandum",
  "directive",
  "circular",
  "report",
  "request",
  "complaint",
  "notification",
  "other",
] as const;
export const correspondence_type_emums = enums(correspondence_type_array);

export const correspondence_status_array = [
  "Draft",
  "Registered",
  "InProgress",
  "PendingSignature",
  "Approved",
  "Sent",
  "Received",
  "Replied",
  "Completed",
  "Rejected",
  "Archived",
  "Cancelled",
] as const;
export const correspondence_status_emums = enums(correspondence_status_array);

export const correspondence_priority_array = [
  "Low",
  "Normal",
  "High",
  "Urgent",
] as const;
export const correspondence_priority_emums = enums(
  correspondence_priority_array,
);

export const correspondence_confidentiality_array = [
  "Public",
  "Internal",
  "Confidential",
  "Secret",
] as const;
export const correspondence_confidentiality_emums = enums(
  correspondence_confidentiality_array,
);

export const recipient_kind_array = ["to", "cc", "bcc"] as const;
export const recipient_kind_emums = enums(recipient_kind_array);

export const party_kind_array = ["internal", "external"] as const;
export const party_kind_emums = enums(party_kind_array);

export const routing_action_array = [
  "refer",
  "cc",
  "review",
  "approve",
  "sign",
  "reply",
  "resolve",
  "complete",
  "return",
] as const;
export const routing_action_emums = enums(routing_action_array);

export const routing_status_array = [
  "pending",
  "in_progress",
  "done",
  "rejected",
  "cancelled",
  "overdue",
] as const;
export const routing_status_emums = enums(routing_status_array);

export const signature_role_array = [
  "author",
  "reviewer",
  "approver",
  "signer",
  "witness",
] as const;
export const signature_role_emums = enums(signature_role_array);

export const signature_status_array = [
  "pending",
  "signed",
  "rejected",
] as const;
export const signature_status_emums = enums(signature_status_array);

export const template_variable_type_array = [
  "text",
  "number",
  "date",
  "boolean",
  "entity",
] as const;
export const template_variable_type_emums = enums(template_variable_type_array);

export const rule_trigger_array = [
  "on_create",
  "on_register",
  "on_receive",
  "on_refer",
  "on_status_change",
  "on_event",
  "scheduled",
] as const;
export const rule_trigger_emums = enums(rule_trigger_array);

export const rule_condition_field_array = [
  "event",
  "direction",
  "type",
  "priority",
  "confidentiality",
  "subject",
  "content",
  "summary",
  "keyword",
  "senderName",
  "senderUnitId",
  "organizationId",
  "relatedEntityType",
  "relatedEntityId",
  "amount",
  "attachmentCount",
] as const;
export const rule_condition_field_emums = enums(rule_condition_field_array);

export const rule_condition_operator_array = [
  "equals",
  "not_equals",
  "contains",
  "starts_with",
  "ends_with",
  "in",
  "gt",
  "lt",
  "exists",
  "regex",
] as const;
export const rule_condition_operator_emums = enums(
  rule_condition_operator_array,
);

export const rule_action_type_array = [
  "assign_unit",
  "assign_user",
  "set_priority",
  "set_category",
  "add_tag",
  "link_entity",
  "notify",
  "request_approval",
  "request_signature",
  "auto_reply",
  "archive",
] as const;
export const rule_action_type_emums = enums(rule_action_type_array);

export const link_entity_type_array = [
  "purchasingRequest",
  "tender",
  "tenderOffer",
  "purchaseOrderItem",
  "budgetLine",
  "budgetAllocation",
  "budgetEncumbrance",
  "paymentOrder",
  "goodsReceipt",
  "inventory",
  "stockMovement",
  "consumption",
  "store",
  "wareModel",
  "ware",
  "account",
  "journalEntry",
  "journalEntryLine",
  "costCenter",
  "fiscalYear",
  "unit",
  "user",
  "organization",
  "other",
] as const;
export const link_entity_type_emums = enums(link_entity_type_array);

export const link_relation_array = [
  "reference",
  "created_from",
  "related_to",
  "approval_request",
  "payment_request",
  "procurement_request",
  "budget_request",
  "inventory_check",
  "accounting_reference",
] as const;
export const link_relation_emums = enums(link_relation_array);

export const notification_channel_array = [
  "in_app",
  "email",
  "sms",
] as const;
export const notification_channel_emums = enums(notification_channel_array);

export const notification_status_array = [
  "pending",
  "sent",
  "read",
  "failed",
] as const;
export const notification_status_emums = enums(notification_status_array);
