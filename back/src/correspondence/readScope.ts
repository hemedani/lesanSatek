import { ObjectId } from "lesan";
import { type ActiveRole, isScopeBypass } from "../../utils/authzPolicy.ts";
import {
  type ScopeLoaderOptions,
  type ScopeUser,
  unitReadScope,
} from "../../utils/readScope.ts";

export type CorrespondenceParty = {
  userId?: string | null;
  unitId?: string | null;
};

export type CorrespondenceUnitRef = {
  _id?: unknown;
  parentUnit?: CorrespondenceUnitRef | null;
  head?: { _id?: unknown } | null;
};

export type CorrespondenceScopeDoc = {
  _id?: unknown;
  confidentiality?: string | null;
  organization?: { _id?: unknown } | null;
  createdBy?: { _id?: unknown } | null;
  assignedTo?: { _id?: unknown } | null;
  senderUnit?: CorrespondenceUnitRef | null;
  ownerUnit?: CorrespondenceUnitRef | null;
  sender?: CorrespondenceParty | null;
  recipients?: CorrespondenceParty[] | null;
  readByUsers?: { _id?: unknown }[] | null;
  readByUnits?: { _id?: unknown }[] | null;
};

export type CorrespondenceConfidentialityOptions = ScopeLoaderOptions & {
  loadUnitHead?: (unitId: string) => Promise<string | null>;
  loadHeadedUnitIds?: (userId: string) => Promise<string[]>;
};

const normalizeId = (value: unknown): string | null => {
  if (value === null || value === undefined || value === "") return null;

  return String(value);
};

const toObjectId = (value: unknown): ObjectId | null => {
  const normalized = normalizeId(value);
  if (!normalized) return null;

  try {
    return new ObjectId(normalized);
  } catch {
    return null;
  }
};

const validObjectIds = (ids: string[]): ObjectId[] => {
  const objectIds: ObjectId[] = [];

  for (const id of ids) {
    const objectId = toObjectId(id);
    if (objectId) objectIds.push(objectId);
  }

  return objectIds;
};

const dedupe = (ids: string[]): string[] => [...new Set(ids)];

const emptyMatch = (): Record<string, unknown> => ({ _id: { $in: [] } });

const userUnitIds = (user: ScopeUser | undefined): string[] =>
  dedupe(
    (user?.units ?? [])
      .map((unit) => normalizeId(unit?._id))
      .filter((id): id is string => id !== null),
  );

const unitChainWithinScope = (
  unit: CorrespondenceScopeDoc["ownerUnit"],
  scopeId: string,
): string[] | null => {
  const chain: string[] = [];
  const seen = new Set<string>();
  let current = unit ?? null;

  while (current) {
    const currentId = normalizeId(current._id);

    if (currentId !== null) {
      if (seen.has(currentId)) break;
      seen.add(currentId);
      chain.push(currentId);

      if (currentId === scopeId) return chain;
    }

    current = current.parentUnit ?? null;
  }

  return null;
};

/**
 * Resolves the unit set used for confidentiality participant matching.
 *
 * Participant matching is derived from the active role's scope, never from the
 * user's full membership when the role is scoped:
 * - any unit-scoped role uses `[scopeId, ...descendants]`; when a descendant
 *   loader is injected it is authoritative. UnitHead without a loader uses
 *   `unitReadScope` (DB loader). Other unit-scoped roles without a loader fall
 *   back to `[scopeId]` plus the document's embedded unit chain only, so they
 *   never inherit the user's other units.
 * - organization-scoped roles use only the user's units inside that
 *   organization; units from other organizations are never included.
 * - unscoped roles use the user's full unit membership.
 */
const scopedParticipantUnitIds = async (
  activeRole: ActiveRole,
  user: ScopeUser | undefined,
  doc: CorrespondenceScopeDoc,
  options: ScopeLoaderOptions,
): Promise<string[]> => {
  if (activeRole.scopeType === "unit") {
    const scopeId = normalizeId(activeRole.scopeId);
    if (scopeId === null) return [];

    if (options.loadDescendantUnitIds) {
      try {
        const descendants = await options.loadDescendantUnitIds(scopeId);

        return dedupe([
          scopeId,
          ...descendants
            .map((unitId) => normalizeId(unitId))
            .filter((id): id is string => id !== null),
        ]);
      } catch {
        return [scopeId];
      }
    }

    if (activeRole.name === "UnitHead") {
      const scope = await unitReadScope(activeRole, user, options);

      if (scope === "all") return [];

      return "unitIds" in scope ? dedupe(scope.unitIds) : [];
    }

    const unitIds = new Set<string>([scopeId]);

    for (const unit of [doc.ownerUnit, doc.senderUnit]) {
      const chain = unitChainWithinScope(unit, scopeId);
      if (chain) {
        for (const id of chain) unitIds.add(id);
      }
    }

    return [...unitIds];
  }

  if (activeRole.scopeType === "organization") {
    const organizationId = normalizeId(activeRole.scopeId);
    if (organizationId === null) return [];

    return dedupe(
      (user?.units ?? [])
        .filter((unit) =>
          normalizeId(unit?.organization?._id) === organizationId
        )
        .map((unit) => normalizeId(unit?._id))
        .filter((id): id is string => id !== null),
    );
  }

  return userUnitIds(user);
};

/**
 * Resolves the unit set used to build the DB-level confidentiality filter.
 *
 * Unlike `scopedParticipantUnitIds`, this cannot inspect a document's embedded
 * unit chain. Callers must not use the resulting filter for unit-scoped roles
 * that are not UnitHead when no descendant loader is available; see
 * `correspondenceConfidentialityFilterApplicable`.
 */
const confidentialityParticipantUnitIds = async (
  activeRole: ActiveRole,
  user: ScopeUser | undefined,
  options: ScopeLoaderOptions,
): Promise<string[]> => {
  if (activeRole.scopeType === "unit") {
    const scopeId = normalizeId(activeRole.scopeId);
    if (scopeId === null) return [];

    if (activeRole.name === "UnitHead") {
      const scope = await unitReadScope(activeRole, user, options);

      if (scope === "all") return [];
      return "unitIds" in scope ? dedupe(scope.unitIds) : [];
    }

    if (options.loadDescendantUnitIds) {
      try {
        const descendants = await options.loadDescendantUnitIds(scopeId);

        return dedupe([
          scopeId,
          ...descendants
            .map((unitId) => normalizeId(unitId))
            .filter((id): id is string => id !== null),
        ]);
      } catch {
        return [scopeId];
      }
    }

    return [scopeId];
  }

  if (activeRole.scopeType === "organization") {
    const organizationId = normalizeId(activeRole.scopeId);
    if (organizationId === null) return [];

    return dedupe(
      (user?.units ?? [])
        .filter((unit) =>
          normalizeId(unit?.organization?._id) === organizationId
        )
        .map((unit) => normalizeId(unit?._id))
        .filter((id): id is string => id !== null),
    );
  }

  return userUnitIds(user);
};

/**
 * Whether the DB-level confidentiality filter is semantically equivalent to
 * `correspondenceConfidentialityMatch`.
 *
 * Unit-scoped roles other than UnitHead rely on the document's embedded unit
 * chain unless a descendant loader is supplied. Since an aggregation match
 * cannot read that chain, those callers must keep the in-memory fallback.
 */
export const correspondenceConfidentialityFilterApplicable = (
  activeRole: ActiveRole,
  user: ScopeUser | undefined,
  options: ScopeLoaderOptions = {},
): boolean => {
  if (isScopeBypass(activeRole, user)) return true;
  if (activeRole.scopeType !== "unit") return true;
  if (activeRole.name === "UnitHead") return true;

  return Boolean(options.loadDescendantUnitIds);
};

/**
 * Builds a Mongo match that mirrors `correspondenceConfidentialityMatch`.
 *
 * Returns `null` for bypass roles and organization-scoped OrgHead (their read
 * match already restricts the organization). For everyone else it allows
 * Public/Internal/missing confidentiality plus Secret/Confidential rows for
 * the named/participant actor.
 */
export const correspondenceConfidentialityFilter = async (
  activeRole: ActiveRole,
  user: ScopeUser | undefined,
  options: CorrespondenceConfidentialityOptions = {},
): Promise<Record<string, unknown> | null> => {
  if (isScopeBypass(activeRole, user)) return null;

  if (
    activeRole.name === "OrgHead" &&
    activeRole.scopeType === "organization"
  ) {
    return null;
  }

  const userId = normalizeId(user?._id);
  const userObjectId = toObjectId(user?._id);

  const secretClauses: Record<string, unknown>[] = [];
  if (userId !== null) {
    secretClauses.push({ "sender.userId": userId });
    secretClauses.push({ "recipients.userId": userId });
  }

  const confidentialClauses: Record<string, unknown>[] = [];
  if (userObjectId) {
    confidentialClauses.push({ "createdBy._id": userObjectId });
    confidentialClauses.push({ "assignedTo._id": userObjectId });
    confidentialClauses.push({ "ownerUnit.head._id": userObjectId });
  }
  if (userId !== null) {
    confidentialClauses.push({ "sender.userId": userId });
    confidentialClauses.push({ "recipients.userId": userId });

    // `ownerUnit.head` is not embedded in stored rows, so resolve units the
    // actor heads through the loader when one is supplied.
    if (options.loadHeadedUnitIds) {
      try {
        const headedUnitIds = validObjectIds(
          dedupe(
            (await options.loadHeadedUnitIds(userId))
              .map((unitId) => normalizeId(unitId))
              .filter((id): id is string => id !== null),
          ),
        );
        if (headedUnitIds.length > 0) {
          confidentialClauses.push({ "ownerUnit._id": { $in: headedUnitIds } });
        }
      } catch {
        // A loader failure must not widen access.
      }
    }
  }

  const unitIds = await confidentialityParticipantUnitIds(
    activeRole,
    user,
    options,
  );
  if (unitIds.length > 0) {
    const unitObjectIds = validObjectIds(unitIds);
    if (unitObjectIds.length > 0) {
      confidentialClauses.push({ "senderUnit._id": { $in: unitObjectIds } });
      confidentialClauses.push({ "ownerUnit._id": { $in: unitObjectIds } });
    }
    confidentialClauses.push({ "sender.unitId": { $in: unitIds } });
    confidentialClauses.push({ "recipients.unitId": { $in: unitIds } });
  }

  // Explicit null is treated as Internal (same as the in-memory matcher,
  // which uses `doc.confidentiality ?? "Internal"`).
  const clauses: Record<string, unknown>[] = [
    { confidentiality: { $in: ["Public", "Internal", null] } },
    { confidentiality: { $exists: false } },
  ];

  if (secretClauses.length > 0) {
    clauses.push({
      $and: [
        { confidentiality: "Secret" },
        { $or: secretClauses },
      ],
    });
  }

  if (confidentialClauses.length > 0) {
    clauses.push({
      $and: [
        { confidentiality: "Confidential" },
        { $or: confidentialClauses },
      ],
    });
  }

  return { $or: clauses };
};

const matchesOrganization = (
  activeRole: ActiveRole,
  doc: CorrespondenceScopeDoc,
): boolean => {
  const scopeId = normalizeId(activeRole.scopeId);
  const organizationId = normalizeId(doc.organization?._id);

  return activeRole.name === "OrgHead" &&
    activeRole.scopeType === "organization" &&
    scopeId !== null &&
    scopeId === organizationId;
};

const isNamedUser = (
  doc: CorrespondenceScopeDoc,
  userId: string | null,
): boolean => {
  if (userId === null) return false;

  if (normalizeId(doc.sender?.userId) === userId) return true;

  return (doc.recipients ?? []).some((recipient) =>
    normalizeId(recipient?.userId) === userId
  );
};

const resolveOwnerUnitHeadId = async (
  doc: CorrespondenceScopeDoc,
  options: CorrespondenceConfidentialityOptions,
): Promise<string | null> => {
  const embedded = normalizeId(doc.ownerUnit?.head?._id);
  if (embedded !== null) return embedded;

  const ownerUnitId = normalizeId(doc.ownerUnit?._id);
  if (ownerUnitId === null || !options.loadUnitHead) return null;

  try {
    return normalizeId(await options.loadUnitHead(ownerUnitId));
  } catch {
    return null;
  }
};

export const isCorrespondenceParticipant = (
  doc: CorrespondenceScopeDoc | null | undefined,
  userId: string | null | undefined,
  unitIds: (string | null | undefined)[] = [],
): boolean => {
  if (!doc) return false;

  const normalizedUserId = normalizeId(userId);

  if (normalizedUserId !== null) {
    if (normalizeId(doc.createdBy?._id) === normalizedUserId) return true;
    if (normalizeId(doc.assignedTo?._id) === normalizedUserId) return true;
    if (normalizeId(doc.sender?.userId) === normalizedUserId) return true;
    if (
      (doc.recipients ?? []).some((recipient) =>
        normalizeId(recipient?.userId) === normalizedUserId
      )
    ) {
      return true;
    }
  }

  const normalizedUnitIds = new Set(
    unitIds
      .map((unitId) => normalizeId(unitId))
      .filter((id): id is string => id !== null),
  );

  if (normalizedUnitIds.size === 0) return false;

  const unitCandidates = [
    normalizeId(doc.senderUnit?._id),
    normalizeId(doc.ownerUnit?._id),
    normalizeId(doc.sender?.unitId),
    ...(doc.recipients ?? []).map((recipient) =>
      normalizeId(recipient?.unitId)
    ),
  ];

  return unitCandidates.some((unitId) =>
    unitId !== null && normalizedUnitIds.has(unitId)
  );
};

export const correspondenceReadMatch = async (
  activeRole: ActiveRole,
  user: ScopeUser | undefined,
  options: ScopeLoaderOptions = {},
): Promise<Record<string, unknown> | null> => {
  if (isScopeBypass(activeRole, user)) return null;

  switch (activeRole.name) {
    case "OrgHead": {
      const organizationId = activeRole.scopeType === "organization"
        ? toObjectId(activeRole.scopeId)
        : null;

      return organizationId
        ? { "organization._id": organizationId }
        : { "organization._id": { $in: [] } };
    }
    case "UnitHead": {
      const scope = await unitReadScope(activeRole, user, options);

      if (scope === "all") return null;
      if (!("unitIds" in scope)) return emptyMatch();

      const unitIds = dedupe(scope.unitIds);
      if (unitIds.length === 0) return emptyMatch();

      const objectIds = validObjectIds(unitIds);

      return {
        $or: [
          { "ownerUnit._id": { $in: objectIds } },
          { "senderUnit._id": { $in: objectIds } },
          { "recipients.unitId": { $in: unitIds } },
          { "readByUnits._id": { $in: objectIds } },
        ],
      };
    }
    case "Employee":
    case "Ordinary": {
      const userId = toObjectId(user?._id);
      const userIdString = normalizeId(user?._id);
      const unitIds = userUnitIds(user);
      const clauses: Record<string, unknown>[] = [];

      if (userId) {
        clauses.push({ "createdBy._id": { $in: [userId] } });
        clauses.push({ "assignedTo._id": { $in: [userId] } });
      }

      if (userIdString !== null) {
        clauses.push({ "sender.userId": { $in: [userIdString] } });
        clauses.push({ "recipients.userId": { $in: [userIdString] } });
      }

      if (unitIds.length > 0) {
        clauses.push({ "recipients.unitId": { $in: unitIds } });
      }

      if (userId) {
        clauses.push({ "readByUsers._id": { $in: [userId] } });
      }

      return clauses.length > 0 ? { $or: clauses } : emptyMatch();
    }
    default:
      return emptyMatch();
  }
};

/**
 * Evaluates only the confidentiality layer for a correspondence document.
 *
 * IMPORTANT: This is NOT a standalone read guard. It intentionally returns
 * `true` for `Public`/`Internal` documents without checking scope. Callers MUST
 * compose it with `correspondenceReadMatch` (or equivalent read-scope
 * enforcement) so that organization/unit scope is applied separately.
 */
export const correspondenceConfidentialityMatch = async (
  activeRole: ActiveRole,
  user: ScopeUser | undefined,
  doc: CorrespondenceScopeDoc | null | undefined,
  options: CorrespondenceConfidentialityOptions = {},
): Promise<boolean> => {
  if (!doc) return false;

  const confidentiality = doc.confidentiality ?? "Internal";

  if (confidentiality === "Public" || confidentiality === "Internal") {
    return true;
  }

  if (isScopeBypass(activeRole, user)) return true;
  if (matchesOrganization(activeRole, doc)) return true;

  const userId = normalizeId(user?._id);

  if (confidentiality === "Secret") {
    return isNamedUser(doc, userId);
  }

  if (confidentiality === "Confidential") {
    if (
      isCorrespondenceParticipant(
        doc,
        userId,
        await scopedParticipantUnitIds(activeRole, user, doc, options),
      )
    ) {
      return true;
    }

    const ownerHeadId = await resolveOwnerUnitHeadId(doc, options);

    return ownerHeadId !== null && ownerHeadId === userId;
  }

  return false;
};
