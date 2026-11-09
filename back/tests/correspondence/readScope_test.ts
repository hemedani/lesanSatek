import { assertEquals, assertThrows } from "@std/assert";
import { ObjectId } from "lesan";
import type { ActiveRole } from "../../utils/authzPolicy.ts";
import {
  assertCanEditCorrespondence,
  assertCanManageCorrespondence,
  assertCanWriteCorrespondence,
  assertCorrespondenceConfidentiality,
  type CorrespondenceUser,
  isCorrespondenceParticipant,
} from "../../src/correspondence/service.ts";
import {
  correspondenceConfidentialityMatch,
  correspondenceReadMatch,
  type CorrespondenceScopeDoc,
} from "../../src/correspondence/readScope.ts";

const ORG_OWN = "507f1f77bcf86cd799439001";
const ORG_FOREIGN = "507f1f77bcf86cd799439002";
const UNIT_OWN = "507f1f77bcf86cd799439011";
const UNIT_CHILD = "507f1f77bcf86cd799439012";
const UNIT_RECIPIENT = "507f1f77bcf86cd799439013";
const UNIT_FOREIGN = "507f1f77bcf86cd799439014";
const USER_AUTHOR = "507f1f77bcf86cd799439021";
const USER_ASSIGNEE = "507f1f77bcf86cd799439022";
const USER_SENDER = "507f1f77bcf86cd799439023";
const USER_RECIPIENT = "507f1f77bcf86cd799439024";
const USER_OWNER_HEAD = "507f1f77bcf86cd799439025";
const USER_SELF = "507f1f77bcf86cd799439026";
const USER_OTHER = "507f1f77bcf86cd799439027";

const role = (overrides: Partial<ActiveRole>): ActiveRole => ({
  roleId: "role-1",
  name: "Employee",
  ...overrides,
});

const user = (
  overrides: Partial<CorrespondenceUser> = {},
): CorrespondenceUser => ({
  _id: USER_SELF,
  isGhost: false,
  units: [],
  ...overrides,
});

const userWithFeature = (
  feature: string,
  overrides: Partial<CorrespondenceUser> = {},
): CorrespondenceUser =>
  user({
    features: [{ feature }],
    ...overrides,
  });

const correspondenceDoc = (
  overrides: Partial<CorrespondenceScopeDoc> = {},
): CorrespondenceScopeDoc => ({
  _id: "correspondence-1",
  confidentiality: "Internal",
  organization: { _id: ORG_OWN },
  createdBy: { _id: USER_AUTHOR },
  assignedTo: { _id: USER_ASSIGNEE },
  sender: { userId: USER_SENDER, unitId: UNIT_OWN },
  recipients: [{ userId: USER_RECIPIENT, unitId: UNIT_RECIPIENT }],
  senderUnit: { _id: UNIT_OWN },
  ownerUnit: { _id: UNIT_OWN, head: { _id: USER_OWNER_HEAD } },
  readByUsers: [],
  readByUnits: [],
  ...overrides,
});

Deno.test("correspondenceReadMatch bypasses manager-like and ghost users", async () => {
  assertEquals(
    await correspondenceReadMatch(role({ name: "Manager" }), user()),
    null,
  );
  assertEquals(
    await correspondenceReadMatch(role({ name: "Admin" }), user()),
    null,
  );
  assertEquals(
    await correspondenceReadMatch(
      role({ name: "Ordinary" }),
      user({ isGhost: true }),
    ),
    null,
  );
});

Deno.test("correspondenceReadMatch scopes OrgHead by organization", async () => {
  const match = await correspondenceReadMatch(
    role({ name: "OrgHead", scopeType: "organization", scopeId: ORG_OWN }),
    user(),
  );

  assertEquals(match, { "organization._id": new ObjectId(ORG_OWN) });

  assertEquals(
    await correspondenceReadMatch(role({ name: "OrgHead" }), user()),
    { "organization._id": { $in: [] } },
  );
  assertEquals(
    await correspondenceReadMatch(
      role({
        name: "OrgHead",
        scopeType: "organization",
        scopeId: "not-an-object-id",
      }),
      user(),
    ),
    { "organization._id": { $in: [] } },
  );
});

Deno.test("correspondenceReadMatch scopes UnitHead to unit and descendants", async () => {
  const match = await correspondenceReadMatch(
    role({ name: "UnitHead", scopeType: "unit", scopeId: UNIT_OWN }),
    user(),
    { loadDescendantUnitIds: () => Promise.resolve([UNIT_CHILD]) },
  );

  assertEquals(match, {
    $or: [
      {
        "ownerUnit._id": {
          $in: [new ObjectId(UNIT_OWN), new ObjectId(UNIT_CHILD)],
        },
      },
      {
        "senderUnit._id": {
          $in: [new ObjectId(UNIT_OWN), new ObjectId(UNIT_CHILD)],
        },
      },
      { "recipients.unitId": { $in: [UNIT_OWN, UNIT_CHILD] } },
      {
        "readByUnits._id": {
          $in: [new ObjectId(UNIT_OWN), new ObjectId(UNIT_CHILD)],
        },
      },
    ],
  });

  assertEquals(
    await correspondenceReadMatch(role({ name: "UnitHead" }), user(), {
      loadDescendantUnitIds: () => Promise.resolve([UNIT_CHILD]),
    }),
    { _id: { $in: [] } },
  );
});

Deno.test("correspondenceReadMatch scopes Employee and Ordinary to self and units", async () => {
  const expected = {
    $or: [
      { "createdBy._id": { $in: [new ObjectId(USER_SELF)] } },
      { "assignedTo._id": { $in: [new ObjectId(USER_SELF)] } },
      { "sender.userId": { $in: [USER_SELF] } },
      { "recipients.userId": { $in: [USER_SELF] } },
      { "recipients.unitId": { $in: [UNIT_OWN, UNIT_CHILD] } },
      { "readByUsers._id": { $in: [new ObjectId(USER_SELF)] } },
    ],
  };

  for (const name of ["Employee", "Ordinary"] as const) {
    const match = await correspondenceReadMatch(
      role({ name }),
      user({
        units: [
          { _id: UNIT_OWN },
          { _id: UNIT_CHILD },
          { _id: UNIT_OWN },
        ],
      }),
    );

    assertEquals(match, expected);
  }
});

Deno.test("correspondenceReadMatch fails closed for self roles without ids", async () => {
  for (const name of ["Employee", "Ordinary"] as const) {
    assertEquals(
      await correspondenceReadMatch(
        role({ name }),
        { isGhost: false, units: [] },
      ),
      { _id: { $in: [] } },
    );
  }
});

Deno.test("correspondenceReadMatch fails closed for StoreHead", async () => {
  assertEquals(
    await correspondenceReadMatch(
      role({ name: "StoreHead", scopeType: "store", scopeId: UNIT_OWN }),
      user(),
    ),
    { _id: { $in: [] } },
  );
  assertEquals(
    await correspondenceReadMatch(role({ name: "StoreHead" }), user()),
    { _id: { $in: [] } },
  );
});

Deno.test("correspondenceConfidentialityMatch allows Public and Internal within scope", async () => {
  for (const confidentiality of ["Public", "Internal"] as const) {
    assertEquals(
      await correspondenceConfidentialityMatch(
        role({ name: "Ordinary" }),
        user({ _id: USER_OTHER }),
        correspondenceDoc({ confidentiality }),
      ),
      true,
    );
  }
});

Deno.test("correspondenceConfidentialityMatch allows managers and admins for every level", async () => {
  for (const name of ["Manager", "Admin"] as const) {
    for (
      const confidentiality of [
        "Public",
        "Internal",
        "Confidential",
        "Secret",
      ] as const
    ) {
      assertEquals(
        await correspondenceConfidentialityMatch(
          role({ name }),
          user({ _id: USER_OTHER }),
          correspondenceDoc({ confidentiality }),
        ),
        true,
      );
    }
  }
});

Deno.test("correspondenceConfidentialityMatch scopes OrgHead to its organization", async () => {
  const orgHead = role({
    name: "OrgHead",
    scopeType: "organization",
    scopeId: ORG_OWN,
  });
  const foreignOrgHead = role({
    name: "OrgHead",
    scopeType: "organization",
    scopeId: ORG_FOREIGN,
  });

  for (const confidentiality of ["Confidential", "Secret"] as const) {
    assertEquals(
      await correspondenceConfidentialityMatch(
        orgHead,
        user({ _id: USER_OTHER }),
        correspondenceDoc({ confidentiality }),
      ),
      true,
    );
    assertEquals(
      await correspondenceConfidentialityMatch(
        foreignOrgHead,
        user({ _id: USER_OTHER }),
        correspondenceDoc({ confidentiality }),
      ),
      false,
    );
  }
});

Deno.test("correspondenceConfidentialityMatch allows Confidential participants and owner head", async () => {
  const doc = correspondenceDoc({ confidentiality: "Confidential" });

  assertEquals(
    await correspondenceConfidentialityMatch(
      role({ name: "Employee" }),
      user({ _id: USER_OTHER, units: [{ _id: UNIT_RECIPIENT }] }),
      doc,
    ),
    true,
  );

  assertEquals(
    await correspondenceConfidentialityMatch(
      role({ name: "Employee" }),
      user({ _id: USER_OWNER_HEAD, units: [] }),
      doc,
    ),
    true,
  );

  assertEquals(
    await correspondenceConfidentialityMatch(
      role({ name: "Employee" }),
      user({ _id: USER_OTHER, units: [{ _id: UNIT_FOREIGN }] }),
      doc,
    ),
    false,
  );
});

Deno.test("correspondenceConfidentialityMatch restricts unit-scoped roles to their unit", async () => {
  const unitHead = role({
    name: "UnitHead",
    scopeType: "unit",
    scopeId: UNIT_OWN,
  });
  const multiOrgUser = user({
    _id: USER_OTHER,
    units: [
      { _id: UNIT_OWN, organization: { _id: ORG_OWN } },
      { _id: UNIT_FOREIGN, organization: { _id: ORG_FOREIGN } },
    ],
  });

  const options = {
    loadDescendantUnitIds: () => Promise.resolve([UNIT_CHILD]),
  };

  assertEquals(
    await correspondenceConfidentialityMatch(
      unitHead,
      multiOrgUser,
      correspondenceDoc({ confidentiality: "Confidential" }),
      options,
    ),
    true,
  );

  assertEquals(
    await correspondenceConfidentialityMatch(
      unitHead,
      multiOrgUser,
      correspondenceDoc({
        confidentiality: "Confidential",
        organization: { _id: ORG_FOREIGN },
        ownerUnit: { _id: UNIT_FOREIGN },
        senderUnit: { _id: UNIT_FOREIGN },
        sender: { userId: USER_SENDER, unitId: UNIT_FOREIGN },
        recipients: [{ userId: USER_RECIPIENT, unitId: UNIT_FOREIGN }],
      }),
      options,
    ),
    false,
  );
});

Deno.test("correspondenceConfidentialityMatch scopes non-head unit roles", async () => {
  const employee = role({
    name: "Employee",
    scopeType: "unit",
    scopeId: UNIT_OWN,
  });
  const multiUnitUser = user({
    _id: USER_OTHER,
    units: [
      { _id: UNIT_OWN, organization: { _id: ORG_OWN } },
      { _id: UNIT_FOREIGN, organization: { _id: ORG_FOREIGN } },
    ],
  });

  assertEquals(
    await correspondenceConfidentialityMatch(
      employee,
      multiUnitUser,
      correspondenceDoc({ confidentiality: "Confidential" }),
    ),
    true,
  );

  assertEquals(
    await correspondenceConfidentialityMatch(
      employee,
      multiUnitUser,
      correspondenceDoc({
        confidentiality: "Confidential",
        organization: { _id: ORG_FOREIGN },
        ownerUnit: { _id: UNIT_FOREIGN },
        senderUnit: { _id: UNIT_FOREIGN },
        sender: { userId: USER_SENDER, unitId: UNIT_FOREIGN },
        recipients: [{ userId: USER_RECIPIENT, unitId: UNIT_FOREIGN }],
      }),
    ),
    false,
  );
});

Deno.test("correspondenceConfidentialityMatch allows descendant recipient units", async () => {
  const unitHead = role({
    name: "UnitHead",
    scopeType: "unit",
    scopeId: UNIT_OWN,
  });
  const options = {
    loadDescendantUnitIds: () => Promise.resolve([UNIT_CHILD]),
  };

  assertEquals(
    await correspondenceConfidentialityMatch(
      unitHead,
      user({ _id: USER_OTHER }),
      correspondenceDoc({
        confidentiality: "Confidential",
        ownerUnit: { _id: UNIT_FOREIGN },
        senderUnit: { _id: UNIT_FOREIGN },
        sender: { userId: USER_SENDER, unitId: UNIT_FOREIGN },
        recipients: [{ userId: USER_RECIPIENT, unitId: UNIT_CHILD }],
      }),
      options,
    ),
    true,
  );

  assertEquals(
    await correspondenceConfidentialityMatch(
      unitHead,
      user({ _id: USER_OTHER }),
      correspondenceDoc({
        confidentiality: "Confidential",
        ownerUnit: { _id: UNIT_FOREIGN },
        senderUnit: { _id: UNIT_FOREIGN },
        sender: { userId: USER_SENDER, unitId: UNIT_FOREIGN },
        recipients: [{ userId: USER_RECIPIENT, unitId: UNIT_CHILD }],
      }),
      { loadDescendantUnitIds: () => Promise.resolve([]) },
    ),
    false,
  );
});

Deno.test("correspondenceConfidentialityMatch scopes OrgHead participants by organization", async () => {
  const orgHead = role({
    name: "OrgHead",
    scopeType: "organization",
    scopeId: ORG_FOREIGN,
  });
  const memberOfDocumentOrg = user({
    _id: USER_OTHER,
    units: [{ _id: UNIT_OWN, organization: { _id: ORG_OWN } }],
  });

  assertEquals(
    await correspondenceConfidentialityMatch(
      orgHead,
      memberOfDocumentOrg,
      correspondenceDoc({ confidentiality: "Confidential" }),
    ),
    false,
  );

  const ownOrgHead = role({
    name: "OrgHead",
    scopeType: "organization",
    scopeId: ORG_OWN,
  });

  assertEquals(
    await correspondenceConfidentialityMatch(
      ownOrgHead,
      memberOfDocumentOrg,
      correspondenceDoc({ confidentiality: "Confidential" }),
    ),
    true,
  );
});

Deno.test("correspondenceConfidentialityMatch resolves owner head through the loader", async () => {
  const doc = correspondenceDoc({
    confidentiality: "Confidential",
    ownerUnit: { _id: UNIT_OWN },
  });

  assertEquals(
    await correspondenceConfidentialityMatch(
      role({ name: "Employee" }),
      user({ _id: USER_OWNER_HEAD, units: [] }),
      doc,
      { loadUnitHead: () => Promise.resolve(USER_OWNER_HEAD) },
    ),
    true,
  );

  assertEquals(
    await correspondenceConfidentialityMatch(
      role({ name: "Employee" }),
      user({ _id: USER_OTHER, units: [] }),
      doc,
      { loadUnitHead: () => Promise.resolve(USER_OWNER_HEAD) },
    ),
    false,
  );
});

Deno.test("correspondenceConfidentialityMatch restricts Secret to named users", async () => {
  const doc = correspondenceDoc({ confidentiality: "Secret" });

  assertEquals(
    await correspondenceConfidentialityMatch(
      role({ name: "Employee" }),
      user({ _id: USER_SENDER }),
      doc,
    ),
    true,
  );
  assertEquals(
    await correspondenceConfidentialityMatch(
      role({ name: "Employee" }),
      user({ _id: USER_RECIPIENT }),
      doc,
    ),
    true,
  );
  assertEquals(
    await correspondenceConfidentialityMatch(
      role({ name: "UnitHead", scopeType: "unit", scopeId: UNIT_OWN }),
      user({ _id: USER_OTHER, units: [{ _id: UNIT_OWN }] }),
      doc,
    ),
    false,
  );
  assertEquals(
    await correspondenceConfidentialityMatch(
      role({ name: "UnitHead", scopeType: "unit", scopeId: UNIT_OWN }),
      user({ _id: USER_OWNER_HEAD, units: [{ _id: UNIT_OWN }] }),
      doc,
    ),
    false,
  );
  assertEquals(
    await correspondenceConfidentialityMatch(
      role({ name: "Employee" }),
      user({ _id: USER_OTHER }),
      doc,
    ),
    false,
  );
});

Deno.test("isCorrespondenceParticipant detects every participant kind", () => {
  const doc = correspondenceDoc();

  assertEquals(isCorrespondenceParticipant(doc, USER_AUTHOR, []), true);
  assertEquals(isCorrespondenceParticipant(doc, USER_ASSIGNEE, []), true);
  assertEquals(isCorrespondenceParticipant(doc, USER_SENDER, []), true);
  assertEquals(isCorrespondenceParticipant(doc, USER_RECIPIENT, []), true);
  assertEquals(isCorrespondenceParticipant(doc, USER_OTHER, [UNIT_OWN]), true);
  assertEquals(
    isCorrespondenceParticipant(doc, USER_OTHER, [UNIT_RECIPIENT]),
    true,
  );
  assertEquals(
    isCorrespondenceParticipant(doc, USER_OTHER, [UNIT_FOREIGN]),
    false,
  );
  assertEquals(isCorrespondenceParticipant(doc, USER_OTHER, []), false);
});

Deno.test("assertCorrespondenceConfidentiality throws when denied", async () => {
  await assertCorrespondenceConfidentiality(
    role({ name: "Manager" }),
    user({ _id: USER_OTHER }),
    correspondenceDoc({ confidentiality: "Secret" }),
  );

  try {
    await assertCorrespondenceConfidentiality(
      role({ name: "Employee" }),
      user({ _id: USER_OTHER }),
      correspondenceDoc({ confidentiality: "Secret" }),
    );
    throw new Error("Expected rejection");
  } catch (error) {
    assertEquals((error as Error).message, "You cant do this");
  }
});

Deno.test("correspondenceConfidentialityMatch fails closed for missing docs", async () => {
  assertEquals(
    await correspondenceConfidentialityMatch(
      role({ name: "Manager" }),
      user(),
      null,
    ),
    false,
  );
  assertEquals(
    await correspondenceConfidentialityMatch(
      role({ name: "Manager" }),
      user(),
      undefined,
    ),
    false,
  );

  try {
    await assertCorrespondenceConfidentiality(
      role({ name: "Manager" }),
      user(),
      undefined,
    );
    throw new Error("Expected rejection");
  } catch (error) {
    assertEquals((error as Error).message, "You cant do this");
  }
});

Deno.test("assertCanWriteCorrespondence allows manager-like users", () => {
  for (const name of ["Manager", "Admin"] as const) {
    assertCanWriteCorrespondence(
      role({ name }),
      user({ _id: USER_OTHER }),
      correspondenceDoc({ organization: { _id: ORG_FOREIGN } }),
    );
  }
});

Deno.test("assertCanWriteCorrespondence scopes OrgHead to its organization", () => {
  const orgHead = role({
    name: "OrgHead",
    scopeType: "organization",
    scopeId: ORG_OWN,
  });

  assertCanWriteCorrespondence(
    orgHead,
    user({ _id: USER_OTHER }),
    correspondenceDoc(),
  );
  assertThrows(
    () =>
      assertCanWriteCorrespondence(
        orgHead,
        user({ _id: USER_OTHER }),
        correspondenceDoc({ organization: { _id: ORG_FOREIGN } }),
      ),
    Error,
    "You cant do this",
  );
});

Deno.test("assertCanWriteCorrespondence scopes UnitHead to its unit tree", () => {
  const unitHead = role({
    name: "UnitHead",
    scopeType: "unit",
    scopeId: UNIT_OWN,
  });

  assertCanWriteCorrespondence(
    unitHead,
    user({ _id: USER_OTHER }),
    correspondenceDoc(),
  );

  assertCanWriteCorrespondence(
    unitHead,
    user({ _id: USER_OTHER }),
    correspondenceDoc({
      ownerUnit: { _id: UNIT_CHILD, parentUnit: { _id: UNIT_OWN } },
    }),
  );

  assertThrows(
    () =>
      assertCanWriteCorrespondence(
        unitHead,
        user({ _id: USER_OTHER }),
        correspondenceDoc({
          ownerUnit: { _id: UNIT_FOREIGN },
          senderUnit: { _id: UNIT_FOREIGN },
        }),
      ),
    Error,
    "You cant do this",
  );
});

Deno.test("assertCanWriteCorrespondence allows authors and unit members, rejects others", () => {
  assertCanWriteCorrespondence(
    role({ name: "Employee" }),
    user({ _id: USER_AUTHOR }),
    correspondenceDoc(),
  );

  assertCanWriteCorrespondence(
    role({ name: "Employee" }),
    user({ _id: USER_OTHER, units: [{ _id: UNIT_OWN }] }),
    correspondenceDoc(),
  );

  assertThrows(
    () =>
      assertCanWriteCorrespondence(
        role({ name: "Employee" }),
        user({ _id: USER_OTHER, units: [{ _id: UNIT_FOREIGN }] }),
        correspondenceDoc(),
      ),
    Error,
    "You cant do this",
  );

  assertCanWriteCorrespondence(
    role({ name: "Ordinary" }),
    user({ _id: USER_AUTHOR }),
    correspondenceDoc(),
  );

  assertThrows(
    () =>
      assertCanWriteCorrespondence(
        role({ name: "Ordinary" }),
        user({ _id: USER_OTHER, units: [{ _id: UNIT_OWN }] }),
        correspondenceDoc(),
      ),
    Error,
    "You cant do this",
  );
});

Deno.test("assertCanManageCorrespondence enforces roles, feature, and document scope", () => {
  for (const name of ["Manager", "Admin"] as const) {
    assertCanManageCorrespondence(
      role({ name }),
      user({ _id: USER_OTHER }),
      correspondenceDoc({ organization: { _id: ORG_FOREIGN } }),
    );
  }

  assertCanManageCorrespondence(
    role({ name: "OrgHead", scopeType: "organization", scopeId: ORG_OWN }),
    user({ _id: USER_OTHER }),
    correspondenceDoc(),
  );
  assertThrows(
    () =>
      assertCanManageCorrespondence(
        role({
          name: "OrgHead",
          scopeType: "organization",
          scopeId: ORG_OWN,
        }),
        user({ _id: USER_OTHER }),
        correspondenceDoc({ organization: { _id: ORG_FOREIGN } }),
      ),
    Error,
    "You cant do this",
  );

  assertCanManageCorrespondence(
    role({ name: "UnitHead", scopeType: "unit", scopeId: UNIT_OWN }),
    user({ _id: USER_OTHER }),
    correspondenceDoc(),
  );
  assertThrows(
    () =>
      assertCanManageCorrespondence(
        role({ name: "UnitHead", scopeType: "unit", scopeId: UNIT_OWN }),
        user({ _id: USER_OTHER }),
        correspondenceDoc({
          ownerUnit: { _id: UNIT_FOREIGN },
          senderUnit: { _id: UNIT_FOREIGN },
        }),
      ),
    Error,
    "You cant do this",
  );

  assertCanManageCorrespondence(
    role({ name: "Employee" }),
    userWithFeature("canManageCorrespondence", {
      _id: USER_OTHER,
      units: [{ _id: UNIT_OWN, organization: { _id: ORG_OWN } }],
    }),
    correspondenceDoc(),
  );

  assertThrows(
    () =>
      assertCanManageCorrespondence(
        role({ name: "Employee" }),
        userWithFeature("canManageCorrespondence", {
          _id: USER_OTHER,
          units: [{ _id: UNIT_FOREIGN, organization: { _id: ORG_FOREIGN } }],
        }),
        correspondenceDoc(),
      ),
    Error,
    "You cant do this",
  );

  assertThrows(
    () =>
      assertCanManageCorrespondence(
        role({ name: "Employee" }),
        userWithFeature("canManageCorrespondence", { _id: USER_OTHER }),
        correspondenceDoc(),
      ),
    Error,
    "You cant do this",
  );

  assertThrows(
    () =>
      assertCanManageCorrespondence(
        role({ name: "Employee" }),
        user({ _id: USER_OTHER }),
        correspondenceDoc(),
      ),
    Error,
    "You cant do this",
  );

  assertThrows(
    () =>
      assertCanManageCorrespondence(
        role({ name: "Ordinary" }),
        userWithFeature("canManageCorrespondence", { _id: USER_OTHER }),
        correspondenceDoc(),
      ),
    Error,
    "You cant do this",
  );
});

Deno.test("assertCanEditCorrespondence requires authorship for Employee", () => {
  for (const name of ["Manager", "Admin"] as const) {
    assertCanEditCorrespondence(
      role({ name }),
      user({ _id: USER_OTHER }),
      correspondenceDoc({ organization: { _id: ORG_FOREIGN } }),
    );
  }

  assertCanEditCorrespondence(
    role({ name: "OrgHead", scopeType: "organization", scopeId: ORG_OWN }),
    user({ _id: USER_OTHER }),
    correspondenceDoc(),
  );
  assertThrows(
    () =>
      assertCanEditCorrespondence(
        role({ name: "OrgHead", scopeType: "organization", scopeId: ORG_OWN }),
        user({ _id: USER_OTHER }),
        correspondenceDoc({ organization: { _id: ORG_FOREIGN } }),
      ),
    Error,
    "You cant do this",
  );

  assertCanEditCorrespondence(
    role({ name: "UnitHead", scopeType: "unit", scopeId: UNIT_OWN }),
    user({ _id: USER_OTHER }),
    correspondenceDoc(),
  );
  assertThrows(
    () =>
      assertCanEditCorrespondence(
        role({ name: "UnitHead", scopeType: "unit", scopeId: UNIT_OWN }),
        user({ _id: USER_OTHER }),
        correspondenceDoc({
          ownerUnit: { _id: UNIT_FOREIGN },
          senderUnit: { _id: UNIT_FOREIGN },
        }),
      ),
    Error,
    "You cant do this",
  );

  assertCanEditCorrespondence(
    role({ name: "Employee" }),
    user({ _id: USER_AUTHOR }),
    correspondenceDoc(),
  );
  assertThrows(
    () =>
      assertCanEditCorrespondence(
        role({ name: "Employee" }),
        user({ _id: USER_OTHER, units: [{ _id: UNIT_OWN }] }),
        correspondenceDoc(),
      ),
    Error,
    "You cant do this",
  );

  assertThrows(
    () =>
      assertCanEditCorrespondence(
        role({ name: "Ordinary" }),
        user({ _id: USER_AUTHOR }),
        correspondenceDoc(),
      ),
    Error,
    "You cant do this",
  );
});
