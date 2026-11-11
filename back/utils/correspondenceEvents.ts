/**
 * Correspondence event hooks.
 *
 * Existing procurement, inventory, and finance actions call
 * `emitCorrespondenceEvent` after their state mutation succeeds. The helper is
 * deliberately best-effort:
 *
 * - it is disabled when `CORRESPONDENCE_EVENTS_ENABLED === "false"`;
 * - it returns silently when the organization or actor cannot be resolved;
 * - it only creates correspondence when an active `on_event` rule matches;
 * - every failure is swallowed so automation can never break the primary
 *   procurement/finance mutation.
 */
import {
  evaluateConditions,
  evaluateCorrespondenceRules,
  loadActiveRules,
  normalizeRuleConditions,
  type RuleContext,
} from "./correspondenceRules.ts";
import type { ActiveRole } from "./authzPolicy.ts";
import type {
  CorrespondenceActor,
  CorrespondenceRelationInput,
} from "../src/correspondence/service.ts";
import {
  createCorrespondence,
  linkEntity,
} from "../src/correspondence/service.ts";

export type CorrespondenceEventName =
  | "purchasingRequest.submitted"
  | "purchasingRequest.stepApproved"
  | "purchasingRequest.stepRejected"
  | "goodsReceipt.completed"
  | "paymentOrder.paid"
  | "budgetEncumbrance.reserved";

export type CorrespondenceEventInput = {
  event: CorrespondenceEventName;
  organizationId?: string;
  actorUserId?: string;
  actorUnitId?: string;
  entityType?: string;
  entityId?: string;
  subject?: string;
  summary?: string;
  extra?: Record<string, unknown>;
  actor?: CorrespondenceActor;
};

const EVENT_LABELS: Record<CorrespondenceEventName, string> = {
  "purchasingRequest.submitted": "Purchasing request submitted",
  "purchasingRequest.stepApproved": "Purchasing request step approved",
  "purchasingRequest.stepRejected": "Purchasing request step rejected",
  "goodsReceipt.completed": "Goods receipt completed",
  "paymentOrder.paid": "Payment order paid",
  "budgetEncumbrance.reserved": "Budget encumbrance reserved",
};

type Doc = Record<string, unknown>;

const normalizeId = (value: unknown): string | null => {
  if (value === null || value === undefined || value === "") return null;
  return String(value);
};

const systemRole = (organizationId: string): ActiveRole => ({
  roleId: "system",
  name: "Admin",
  scopeType: "organization",
  scopeId: organizationId,
});

const systemActor = (
  organizationId: string,
  actorUserId: string,
  source?: CorrespondenceActor,
): CorrespondenceActor => ({
  // Manager/Admin bypass scope and feature checks intentionally: event
  // automation must never be blocked by the human actor's domain permissions.
  activeRole: systemRole(organizationId),
  user: {
    ...(source?.user ?? {}),
    _id: actorUserId,
    first_name: source?.user?.first_name ?? "System",
    last_name: source?.user?.last_name ?? "Automation",
    isGhost: false,
  },
});

const preferredActor = (
  actor: CorrespondenceActor | undefined,
  actorUserId: string,
): CorrespondenceActor | undefined =>
  actor
    ? {
      activeRole: actor.activeRole,
      user: { ...actor.user, _id: actorUserId },
    }
    : undefined;

const buildContext = (input: CorrespondenceEventInput): RuleContext => {
  const organizationId = normalizeId(input.organizationId) as string;
  const context: RuleContext = {
    ...(input.extra ?? {}),
    event: input.event,
    organizationId,
    actorUserId: normalizeId(input.actorUserId) ?? undefined,
    actorUnitId: normalizeId(input.actorUnitId) ?? undefined,
    correspondence: {},
    links: input.entityType && input.entityId
      ? [{ entityType: input.entityType, entityId: input.entityId }]
      : [],
  };

  return context;
};

const ruleMatches = (rule: Doc, context: RuleContext): boolean => {
  try {
    return evaluateConditions(
      normalizeRuleConditions(rule.conditions),
      context,
    );
  } catch {
    return false;
  }
};

const createMemo = async (
  input: CorrespondenceEventInput,
  organizationId: string,
  actorUserId: string,
  actor: CorrespondenceActor,
): Promise<Doc | null> => {
  const senderUnitId = normalizeId(input.actorUnitId) ?? undefined;
  const relationInput: CorrespondenceRelationInput = {
    organizationId,
    direction: "internal",
    type: "notification",
    priority: "Normal",
    confidentiality: "Internal",
    subject: input.subject ?? EVENT_LABELS[input.event],
    summary: input.summary ?? EVENT_LABELS[input.event],
    content: typeof input.extra?.content === "string"
      ? input.extra.content
      : undefined,
    senderUnitId,
    ownerUnitId: senderUnitId,
  };

  const preferred = preferredActor(input.actor, actorUserId);
  if (preferred) {
    try {
      return await createCorrespondence(preferred, relationInput);
    } catch {
      // Fall back to the synthetic Admin actor below.
    }
  }

  return await createCorrespondence(actor, relationInput);
};

export const emitCorrespondenceEvent = async (
  input: CorrespondenceEventInput,
): Promise<void> => {
  const organizationId = normalizeId(input.organizationId);
  const actorUserId = normalizeId(input.actorUserId ?? input.actor?.user?._id);

  if (!organizationId || !actorUserId) return;

  try {
    if (Deno.env.get("CORRESPONDENCE_EVENTS_ENABLED") === "false") return;

    const context = buildContext(input);
    const rules = await loadActiveRules(organizationId, "on_event");

    if (!rules.some((rule) => ruleMatches(rule, context))) return;

    const actor = systemActor(organizationId, actorUserId, input.actor);
    const memo = await createMemo(
      input,
      organizationId,
      actorUserId,
      actor,
    );

    if (!memo?._id) return;

    if (input.entityType && input.entityId) {
      try {
        await linkEntity(actor, {
          _id: String(memo._id),
          entityType: input.entityType,
          entityId: input.entityId,
          relation: "related_to",
        });
      } catch {
        // Unsupported or inaccessible link types must not block the memo.
      }
    }

    try {
      await evaluateCorrespondenceRules({
        organizationId,
        trigger: "on_event",
        context: { ...context, correspondence: memo },
        actor,
      });
    } catch {
      // Rule evaluation is best-effort.
    }
  } catch {
    // Automation must never fail the primary action.
  }
};
