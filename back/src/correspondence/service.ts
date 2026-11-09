import { type ActiveRole, isScopeBypass } from "../../utils/authzPolicy.ts";
import { hasFeature } from "../../utils/checkFeature.ts";
import type { ScopeUser } from "../../utils/readScope.ts";
import { throwError } from "../../utils/throwError.ts";
import {
  correspondenceConfidentialityMatch,
  type CorrespondenceConfidentialityOptions,
  type CorrespondenceScopeDoc,
  isCorrespondenceParticipant,
} from "./readScope.ts";

export {
  type CorrespondenceConfidentialityOptions,
  type CorrespondenceScopeDoc,
  isCorrespondenceParticipant,
};

export type CorrespondenceUser = ScopeUser & {
  features?: { feature: string }[];
};

const FORBIDDEN = "You cant do this";

const normalizeId = (value: unknown): string | null => {
  if (value === null || value === undefined || value === "") return null;

  return String(value);
};

const userUnitIds = (user: CorrespondenceUser | undefined): string[] =>
  (user?.units ?? [])
    .map((unit) => normalizeId(unit?._id))
    .filter((id): id is string => id !== null);

const userOrganizationIds = (
  user: CorrespondenceUser | undefined,
): string[] =>
  (user?.units ?? [])
    .map((unit) => normalizeId(unit?.organization?._id))
    .filter((id): id is string => id !== null);

const embeddedUnitMatchesScope = (
  unit: CorrespondenceScopeDoc["ownerUnit"],
  scopeId: string,
): boolean => {
  const seen = new Set<string>();
  let current = unit ?? null;

  while (current) {
    const currentId = normalizeId(current._id);

    if (currentId !== null) {
      if (currentId === scopeId) return true;
      if (seen.has(currentId)) return false;
      seen.add(currentId);
    }

    current = current.parentUnit ?? null;
  }

  return false;
};

const isUnitMember = (
  user: CorrespondenceUser | undefined,
  unitId: unknown,
): boolean => {
  const normalizedUnitId = normalizeId(unitId);
  if (normalizedUnitId === null) return false;

  return userUnitIds(user).includes(normalizedUnitId);
};

const unitIsWithinUserUnits = (
  user: CorrespondenceUser | undefined,
  unit: CorrespondenceScopeDoc["ownerUnit"],
): boolean => {
  const memberUnitIds = new Set(userUnitIds(user));
  if (memberUnitIds.size === 0) return false;

  const seen = new Set<string>();
  let current = unit ?? null;

  while (current) {
    const currentId = normalizeId(current._id);

    if (currentId !== null) {
      if (memberUnitIds.has(currentId)) return true;
      if (seen.has(currentId)) return false;
      seen.add(currentId);
    }

    current = current.parentUnit ?? null;
  }

  return false;
};

const isDocumentInUserScope = (
  user: CorrespondenceUser | undefined,
  doc: CorrespondenceScopeDoc,
): boolean => {
  const organizationId = normalizeId(doc.organization?._id);

  if (
    organizationId !== null &&
    userOrganizationIds(user).includes(organizationId)
  ) {
    return true;
  }

  return unitIsWithinUserUnits(user, doc.ownerUnit) ||
    unitIsWithinUserUnits(user, doc.senderUnit);
};

const matchesOrganization = (
  activeRole: ActiveRole,
  doc: CorrespondenceScopeDoc,
): boolean => {
  const scopeId = normalizeId(activeRole.scopeId);

  return activeRole.name === "OrgHead" &&
    activeRole.scopeType === "organization" &&
    scopeId !== null &&
    scopeId === normalizeId(doc.organization?._id);
};

const matchesUnitScope = (
  activeRole: ActiveRole,
  doc: CorrespondenceScopeDoc,
): boolean => {
  const scopeId = normalizeId(activeRole.scopeId);
  if (scopeId === null) return false;

  return embeddedUnitMatchesScope(doc.ownerUnit, scopeId) ||
    embeddedUnitMatchesScope(doc.senderUnit, scopeId);
};

const isAuthor = (
  user: CorrespondenceUser | undefined,
  doc: CorrespondenceScopeDoc,
): boolean => {
  const userId = normalizeId(user?._id);

  return userId !== null && userId === normalizeId(doc.createdBy?._id);
};

const userHasManageFeature = (
  activeRole: ActiveRole,
  user: CorrespondenceUser | undefined,
): boolean => {
  if (!user) return false;

  return hasFeature(
    user as unknown as Parameters<typeof hasFeature>[0],
    "canManageCorrespondence",
    activeRole,
  );
};

/**
 * Asserts the confidentiality layer for a correspondence document.
 *
 * IMPORTANT: This is NOT a standalone read guard. `Public`/`Internal` documents
 * pass here without a scope check by design. Callers MUST also enforce read
 * scope via `correspondenceReadMatch` (or an equivalent) before treating the
 * document as readable.
 */
export const assertCorrespondenceConfidentiality = async (
  activeRole: ActiveRole,
  user: CorrespondenceUser | undefined,
  doc: CorrespondenceScopeDoc | null | undefined,
  options: CorrespondenceConfidentialityOptions = {},
): Promise<void> => {
  const allowed = await correspondenceConfidentialityMatch(
    activeRole,
    user,
    doc,
    options,
  );

  if (!allowed) throwError(FORBIDDEN);
};

export const assertCanWriteCorrespondence = (
  activeRole: ActiveRole,
  user: CorrespondenceUser | undefined,
  doc: CorrespondenceScopeDoc | null | undefined,
): void => {
  if (isScopeBypass(activeRole, user)) return;
  if (!doc) throwError(FORBIDDEN);
  const target = doc as CorrespondenceScopeDoc;

  switch (activeRole.name) {
    case "OrgHead":
      if (matchesOrganization(activeRole, target)) return;
      break;
    case "UnitHead":
      if (
        activeRole.scopeType === "unit" && matchesUnitScope(activeRole, target)
      ) {
        return;
      }
      break;
    case "Employee":
      if (isAuthor(user, target)) return;
      if (
        isUnitMember(user, target.ownerUnit?._id) ||
        isUnitMember(user, target.senderUnit?._id)
      ) {
        return;
      }
      break;
    case "Ordinary":
      if (isAuthor(user, target)) return;
      break;
    default:
      break;
  }

  throwError(FORBIDDEN);
};

export const assertCanEditCorrespondence = (
  activeRole: ActiveRole,
  user: CorrespondenceUser | undefined,
  doc: CorrespondenceScopeDoc | null | undefined,
): void => {
  if (isScopeBypass(activeRole, user)) return;
  if (!doc) throwError(FORBIDDEN);
  const target = doc as CorrespondenceScopeDoc;

  switch (activeRole.name) {
    case "OrgHead":
      if (matchesOrganization(activeRole, target)) return;
      break;
    case "UnitHead":
      if (
        activeRole.scopeType === "unit" && matchesUnitScope(activeRole, target)
      ) {
        return;
      }
      break;
    case "Employee":
      if (isAuthor(user, target)) return;
      break;
    default:
      break;
  }

  throwError(FORBIDDEN);
};

export const assertCanManageCorrespondence = (
  activeRole: ActiveRole,
  user: CorrespondenceUser | undefined,
  doc: CorrespondenceScopeDoc | null | undefined,
): void => {
  if (isScopeBypass(activeRole, user)) return;
  if (!doc) throwError(FORBIDDEN);
  const target = doc as CorrespondenceScopeDoc;

  switch (activeRole.name) {
    case "OrgHead":
      if (matchesOrganization(activeRole, target)) return;
      break;
    case "UnitHead":
      if (
        activeRole.scopeType === "unit" && matchesUnitScope(activeRole, target)
      ) {
        return;
      }
      break;
    case "Employee":
      if (
        userHasManageFeature(activeRole, user) &&
        isDocumentInUserScope(user, target)
      ) {
        return;
      }
      break;
    default:
      break;
  }

  throwError(FORBIDDEN);
};
