import { assert, assertEquals } from "@std/assert";
import { feature_array } from "../../models/featureConstants.ts";
import * as excludes from "../../models/excludes.ts";

const correspondenceFeatures = [
  "canManageCorrespondence",
  "canReadCorrespondence",
  "canReferCorrespondence",
  "canApproveCorrespondence",
  "canArchiveCorrespondence",
  "canDispatchCorrespondence",
  "canManageCorrespondenceTemplates",
  "canManageCorrespondenceRules",
  "canViewCorrespondenceReports",
  "canUseCorrespondenceAI",
];

const correspondenceExcludes = [
  "correspondence_excludes",
  "correspondenceRouting_excludes",
  "correspondenceSignature_excludes",
  "correspondenceTemplate_excludes",
  "correspondenceCategory_excludes",
  "correspondenceRule_excludes",
  "correspondenceLink_excludes",
  "correspondenceNotification_excludes",
  "correspondenceSequence_excludes",
];

Deno.test("feature_array contains all correspondence features", () => {
  for (const feature of correspondenceFeatures) {
    assert(
      (feature_array as readonly string[]).includes(feature),
      `feature_array is missing ${feature}`,
    );
  }
});

Deno.test("models/excludes exports all correspondence excludes arrays", () => {
  for (const name of correspondenceExcludes) {
    const value = (excludes as Record<string, unknown>)[name];
    assertEquals(Array.isArray(value), true, `missing ${name}`);
    assertEquals(value, ["createdAt", "updatedAt"], `bad ${name}`);
  }
});

const correspondenceFactories = [
  "correspondences",
  "correspondenceRoutings",
  "correspondenceSignatures",
  "correspondenceTemplates",
  "correspondenceCategories",
  "correspondenceRules",
  "correspondenceLinks",
  "correspondenceNotifications",
  "correspondenceSequences",
];

const correspondenceEnums: Record<string, readonly string[]> = {
  correspondence_direction_array: ["incoming", "outgoing", "internal"],
  correspondence_type_array: [
    "letter",
    "memorandum",
    "directive",
    "circular",
    "report",
    "request",
    "complaint",
    "notification",
    "other",
  ],
  correspondence_status_array: [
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
  ],
  correspondence_priority_array: ["Low", "Normal", "High", "Urgent"],
  correspondence_confidentiality_array: [
    "Public",
    "Internal",
    "Confidential",
    "Secret",
  ],
  recipient_kind_array: ["to", "cc", "bcc"],
  party_kind_array: ["internal", "external"],
  routing_action_array: [
    "refer",
    "cc",
    "review",
    "approve",
    "sign",
    "reply",
    "resolve",
    "complete",
    "return",
  ],
  routing_status_array: [
    "pending",
    "in_progress",
    "done",
    "rejected",
    "cancelled",
    "overdue",
  ],
  signature_role_array: [
    "author",
    "reviewer",
    "approver",
    "signer",
    "witness",
  ],
  signature_status_array: ["pending", "signed", "rejected"],
  template_variable_type_array: [
    "text",
    "number",
    "date",
    "boolean",
    "entity",
  ],
  rule_trigger_array: [
    "on_create",
    "on_register",
    "on_receive",
    "on_refer",
    "on_status_change",
    "on_event",
    "scheduled",
  ],
  rule_condition_field_array: [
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
  ],
  rule_condition_operator_array: [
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
  ],
  rule_action_type_array: [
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
  ],
  link_entity_type_array: [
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
  ],
  link_relation_array: [
    "reference",
    "created_from",
    "related_to",
    "approval_request",
    "payment_request",
    "procurement_request",
    "budget_request",
    "inventory_check",
    "accounting_reference",
  ],
  notification_channel_array: ["in_app", "email", "sms"],
  notification_status_array: ["pending", "sent", "read", "failed"],
};

const RUN_ID = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
Deno.env.set("MONGO_DB", `lesanSatek_correspondence_test_${RUN_ID}`);
Deno.env.set("APP_PORT", "0");
Deno.env.set("ENV", "test");

// Import the app entry point first so the circular model/coreApp wiring is
// fully initialized before we inspect the model barrel (the model modules
// import coreApp from ../../mod.ts themselves).
await import("../../mod.ts");
const models = await import("../../models/mod.ts") as Record<string, unknown>;

Deno.test("models/mod exports all correspondence model factories", () => {
  for (const name of correspondenceFactories) {
    assertEquals(
      typeof models[name],
      "function",
      `models/mod is missing factory ${name}`,
    );
  }
});

Deno.test("models/mod exports createCorrespondenceIndexes", () => {
  assertEquals(
    typeof models.createCorrespondenceIndexes,
    "function",
    "models/mod is missing createCorrespondenceIndexes",
  );
});

Deno.test("models/mod exports every correspondence enum array verbatim", () => {
  for (const [name, values] of Object.entries(correspondenceEnums)) {
    const actual = models[name];
    assertEquals(Array.isArray(actual), true, `models/mod is missing ${name}`);
    assertEquals(
      [...(actual as readonly string[])],
      [...values],
      `${name} has unexpected values`,
    );
  }
});
