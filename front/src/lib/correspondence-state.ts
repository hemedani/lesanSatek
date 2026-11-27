import {
  STATUS,
  type CorrespondenceStatus,
  type Direction,
} from "@/lib/correspondence-labels";

export type CorrespondenceActionName =
  | "register"
  | "send"
  | "receive"
  | "refer"
  | "reply"
  | "assign"
  | "complete"
  | "archive"
  | "cancel"
  | "sign";

export interface CorrespondenceActionDoc {
  status?: string;
  direction?: string;
  confidentiality?: string;
}

export interface CorrespondencePermissions {
  canManage?: boolean;
  canDispatch?: boolean;
  canArchive?: boolean;
  canRefer?: boolean;
  canReply?: boolean;
  canSign?: boolean;
  canUseAI?: boolean;
}

export interface CorrespondencePermissionInput {
  roleNames?: string[];
  features?: string[];
}

export const ACTION_LABELS: Record<CorrespondenceActionName, string> = {
  register: "ثبت و شماره‌گذاری",
  send: "ارسال",
  receive: "دریافت",
  refer: "ارجاع",
  reply: "پاسخ",
  assign: "تخصیص",
  complete: "تکمیل",
  archive: "بایگانی",
  cancel: "لغو",
  sign: "امضا",
};

export const TRANSITIONS: Record<CorrespondenceStatus, readonly CorrespondenceStatus[]> = {
  Draft: ["Registered", "Cancelled"],
  Registered: ["InProgress", "PendingSignature", "Sent", "Received", "Cancelled", "Archived"],
  InProgress: [
    "PendingSignature",
    "Approved",
    "Sent",
    "Received",
    "Replied",
    "Completed",
    "Rejected",
    "Cancelled",
  ],
  PendingSignature: ["Approved", "Rejected", "Cancelled"],
  Approved: ["Sent", "Completed", "Cancelled"],
  Sent: ["Replied", "Completed", "Archived"],
  Received: ["InProgress", "Replied", "Completed", "Archived"],
  Replied: ["Completed", "Archived"],
  Completed: ["Archived"],
  Rejected: ["Archived", "Cancelled"],
  Archived: [],
  Cancelled: ["Archived"],
};

const STATUS_SET = new Set<string>(STATUS);

export function isCorrespondenceStatus(value: string | undefined): value is CorrespondenceStatus {
  return !!value && STATUS_SET.has(value);
}

export function canTransition(
  from: string | undefined,
  to: string | undefined,
  direction?: string,
): boolean {
  if (!isCorrespondenceStatus(from) || !isCorrespondenceStatus(to)) return false;
  if (!TRANSITIONS[from].includes(to)) return false;
  if (to === "Sent" && direction && direction !== "outgoing") return false;
  if (to === "Received" && direction && direction !== "incoming") return false;
  return true;
}

export function isReadOnly(doc: CorrespondenceActionDoc): boolean {
  return doc.status === "Archived" || doc.status === "Cancelled";
}

export function isSentAllowed(doc: CorrespondenceActionDoc): boolean {
  return doc.direction === "outgoing" && canTransition(doc.status, "Sent", doc.direction);
}

export function isReceiveAllowed(doc: CorrespondenceActionDoc): boolean {
  return doc.direction === "incoming" && canTransition(doc.status, "Received", doc.direction);
}

export function availableActions(
  doc: CorrespondenceActionDoc,
  permissions: CorrespondencePermissions = {},
): CorrespondenceActionName[] {
  if (isReadOnly(doc)) return [];

  const canManage = permissions.canManage !== false;
  const canDispatch = permissions.canDispatch !== false;
  const canArchive = permissions.canArchive !== false;
  const canRefer = permissions.canRefer !== false;
  const canReply = permissions.canReply !== false;
  const canSign = permissions.canSign !== false;

  const result: CorrespondenceActionName[] = [];
  const push = (action: CorrespondenceActionName, allowed = true) => {
    if (allowed && !result.includes(action)) result.push(action);
  };

  switch (doc.status) {
    case "Draft":
      push("register", canManage);
      push("cancel", canArchive && canTransition(doc.status, "Cancelled", doc.direction));
      break;
    case "Registered":
      push("receive", canManage && isReceiveAllowed(doc));
      push("refer", canRefer);
      push("assign", canManage);
      push("archive", canArchive && canTransition(doc.status, "Archived", doc.direction));
      push("cancel", canArchive);
      break;
    case "InProgress":
      push("receive", canManage && isReceiveAllowed(doc));
      push("refer", canRefer);
      push("assign", canManage);
      push("complete", canArchive && canTransition(doc.status, "Completed", doc.direction));
      push("cancel", canArchive);
      break;
    case "PendingSignature":
      push("sign", canSign);
      push("cancel", canArchive);
      break;
    case "Approved":
      push("send", canDispatch && isSentAllowed(doc));
      push("complete", canArchive && canTransition(doc.status, "Completed", doc.direction));
      push("cancel", canArchive);
      break;
    case "Sent":
      push("reply", canReply);
      push("complete", canArchive && canTransition(doc.status, "Completed", doc.direction));
      push("archive", canArchive && canTransition(doc.status, "Archived", doc.direction));
      break;
    case "Received":
      push("reply", canReply);
      push("complete", canArchive && canTransition(doc.status, "Completed", doc.direction));
      push("archive", canArchive && canTransition(doc.status, "Archived", doc.direction));
      break;
    case "Replied":
      push("complete", canArchive && canTransition(doc.status, "Completed", doc.direction));
      push("archive", canArchive && canTransition(doc.status, "Archived", doc.direction));
      break;
    case "Completed":
      push("archive", canArchive && canTransition(doc.status, "Archived", doc.direction));
      break;
    case "Rejected":
      push("archive", canArchive && canTransition(doc.status, "Archived", doc.direction));
      push("cancel", canArchive);
      break;
    default:
      break;
  }

  return result;
}

/**
 * Roles that bypass *feature* checks. Only Manager/Admin do — the backend's
 * `assertFeatureScoped` exempts exactly those two (`isScopeBypass`), and an
 * OrgHead is feature-gated like any other scoped role. Treating OrgHead as a
 * feature super-user here is what made the inbox offer «بایگانی» to a role the
 * backend then refused with "You cant do this".
 */
const SUPER_ROLES = ["Manager", "Admin"];
const WRITE_ROLES = ["Manager", "Admin", "OrgHead", "UnitHead"];

export function permissionsFromUser(input: CorrespondencePermissionInput): CorrespondencePermissions {
  const roleNames = input.roleNames ?? [];
  const features = input.features ?? [];
  const isSuper = roleNames.some((role) => SUPER_ROLES.includes(role));
  const canWrite = roleNames.some((role) => WRITE_ROLES.includes(role));
  const canReply = canWrite || roleNames.includes("Employee");
  const has = (feature: string) => isSuper || features.includes(feature);

  return {
    canManage: canWrite && has("canManageCorrespondence"),
    canDispatch: canWrite && has("canDispatchCorrespondence"),
    canArchive: canWrite && has("canArchiveCorrespondence"),
    canRefer: canWrite,
    canReply,
    canSign: canWrite,
    canUseAI: has("canUseCorrespondenceAI"),
  };
}

export function directionIsIncoming(direction: Direction | string | undefined): boolean {
  return direction === "incoming";
}
