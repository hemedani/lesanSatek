/**
 * Integration tests for safe linked-entity reads.
 *
 * A throwaway database (lesanSatek_test_correspondence_integration_*) is used
 * and dropped afterwards. The correspondence integration helpers are exercised
 * directly so the tests do not depend on the Lesan HTTP/context layer.
 *
 * Part A covers access checks, snapshots, and linked context. Part B
 * (createDraftPurchasingRequest) is added by the follow-up task.
 *
 * Run with: deno task test
 */
import { assert, assertEquals, assertRejects } from "@std/assert";
import { MongoClient, ObjectId } from "lesan";
import type { ActiveRole } from "../../utils/authzPolicy.ts";
import type { CorrespondenceUser } from "../../src/correspondence/service.ts";

const RUN_ID = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const DB_NAME = `lesanSatek_test_correspondence_integration_${RUN_ID}`;
const MONGO_URI = Deno.env.get("MONGO_URI") || "mongodb://127.0.0.1:27017/";

Deno.env.set("MONGO_DB", DB_NAME);
Deno.env.set("APP_PORT", "0");
Deno.env.set("ENV", "test");

type Doc = Record<string, unknown>;
type Model = {
  insertOne: (args: unknown) => Promise<Doc | null>;
  findOne: (args: unknown) => Promise<Doc | null>;
  find: (args: unknown) => { toArray: () => Promise<Doc[]> };
  countDocument: (args: unknown) => Promise<number>;
  deleteOne: (args: unknown) => Promise<unknown>;
};

const mod = await import("../../mod.ts") as unknown as {
  user: Model;
  organization: Model;
  unit: Model;
  correspondence: Model;
  correspondenceLink: Model;
  wareType: Model;
  wareClass: Model;
  wareGroup: Model;
  wareModel: Model;
  ware: Model;
  inventory: Model;
  store: Model;
  fiscalYear: Model;
  budgetLine: Model;
  purchasingRequest: Model;
};

const {
  user,
  organization,
  unit,
  correspondence,
  correspondenceLink,
  wareType,
  wareClass,
  wareGroup,
  wareModel,
  ware,
  inventory,
  store,
  fiscalYear,
  budgetLine,
  purchasingRequest,
} = mod;

const { createCorrespondence } = await import(
  "../../src/correspondence/service.ts"
);
const { createCorrespondenceIndexes } = await import("../../models/mod.ts");
const { assertLinkReadAccess, loadLinkedContext, snapshotLinkedEntity } =
  await import("../../utils/correspondenceIntegration.ts");

type IntegrationUser = CorrespondenceUser & {
  allowWareModelIds?: string[];
};

type LinkContextEntry = {
  entityType: string;
  entityId: string;
  relation: string;
  accessible: boolean;
  snapshot?: Doc;
  live?: Doc;
};

const idOf = (doc: Doc | null | undefined): string => String(doc?._id);

const relation = (
  id: string,
  relatedRelations: Record<string, boolean> = {},
): Doc => ({
  _ids: new ObjectId(id),
  relatedRelations,
});

const createUser = async (options: {
  label: string;
  role: ActiveRole;
  features?: string[];
  unitIds?: string[];
  organizationIds?: string[];
  allowWareModelIds?: string[];
}): Promise<Doc> => {
  const relations: Record<string, unknown> = {};

  if (options.organizationIds?.length) {
    relations.organizations = {
      _ids: options.organizationIds.map((id) => new ObjectId(id)),
      relatedRelations: { users: true },
    };
  }

  if (options.unitIds?.length) {
    relations.units = {
      _ids: options.unitIds.map((id) => new ObjectId(id)),
      relatedRelations: { members: true },
    };
  }

  const created = await user.insertOne({
    doc: {
      first_name: "Integration",
      last_name: options.label,
      gender: "Male",
      mobile: `0915${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`,
      email:
        `correspondence_integration_${options.label}_${RUN_ID}@example.com`,
      password: "not-used",
      isGhost: false,
      features: (options.features ?? []).map((feature) => ({ feature })),
      allowWareModelIds: options.allowWareModelIds,
      roles: [options.role],
    },
    relations,
    projection: {
      _id: 1,
      first_name: 1,
      last_name: 1,
      features: 1,
      allowWareModelIds: 1,
    },
  });

  return created as Doc;
};

const createOrganization = async (
  creatorId: string,
  label: string,
): Promise<string> => {
  const created = await organization.insertOne({
    doc: {
      name: `Integration Org ${label}`,
      enName: `Integration Org ${label}`,
    },
    relations: {
      creator: relation(creatorId, { createdOrganizations: true }),
    },
    projection: { _id: 1 },
  });

  return idOf(created);
};

const createUnit = async (
  organizationId: string,
  label: string,
  type = "Administration",
): Promise<string> => {
  const created = await unit.insertOne({
    doc: {
      name: `Integration Unit ${label}`,
      enName: `Integration Unit ${label}`,
      type,
      isActive: true,
    },
    relations: {
      organization: relation(organizationId, { units: true }),
    },
    projection: { _id: 1 },
  });

  return idOf(created);
};

const createWareHierarchy = async (
  creatorId: string,
  label: string,
): Promise<{
  wareTypeId: string;
  wareClassId: string;
  wareGroupId: string;
  wareModelId: string;
  wareId: string;
}> => {
  const typeDoc = await wareType.insertOne({
    doc: { name: `Type ${label}`, enName: `Type ${label}` },
    relations: { creator: relation(creatorId) },
    projection: { _id: 1 },
  });
  const wareTypeId = idOf(typeDoc);

  const classDoc = await wareClass.insertOne({
    doc: { name: `Class ${label}`, enName: `Class ${label}` },
    relations: {
      creator: relation(creatorId),
      wareType: relation(wareTypeId, { wareClasses: true }),
    },
    projection: { _id: 1 },
  });
  const wareClassId = idOf(classDoc);

  const groupDoc = await wareGroup.insertOne({
    doc: { name: `Group ${label}`, enName: `Group ${label}` },
    relations: {
      creator: relation(creatorId),
      wareType: relation(wareTypeId, { wareGroups: true }),
    },
    projection: { _id: 1 },
  });
  const wareGroupId = idOf(groupDoc);

  const modelDoc = await wareModel.insertOne({
    doc: { name: `Model ${label}`, enName: `Model ${label}` },
    relations: {
      creator: relation(creatorId),
      wareType: relation(wareTypeId, { wareModels: true }),
      wareClass: relation(wareClassId, { wareModels: true }),
      wareGroup: relation(wareGroupId, { wareModels: true }),
    },
    projection: { _id: 1 },
  });
  const wareModelId = idOf(modelDoc);

  const wareDoc = await ware.insertOne({
    doc: { name: `Ware ${label}`, enName: `Ware ${label}`, price: 100 },
    relations: {
      creator: relation(creatorId),
      wareType: relation(wareTypeId, { wares: true }),
      wareClass: relation(wareClassId, { wares: true }),
      wareGroup: relation(wareGroupId, { wares: true }),
      wareModel: relation(wareModelId, { wares: true }),
    },
    projection: { _id: 1 },
  });

  return {
    wareTypeId,
    wareClassId,
    wareGroupId,
    wareModelId,
    wareId: idOf(wareDoc),
  };
};

const createFiscalYear = async (
  organizationId: string,
  label: string,
): Promise<string> => {
  const created = await fiscalYear.insertOne({
    doc: {
      name: `FY ${label}`,
      startDate: new Date("2024-01-01T00:00:00.000Z"),
      endDate: new Date("2024-12-31T23:59:59.000Z"),
      isActive: true,
      status: "open",
    },
    relations: {
      organization: relation(organizationId, { fiscalYears: true }),
    },
    projection: { _id: 1 },
  });

  return idOf(created);
};

const createBudgetLine = async (
  organizationId: string,
  fiscalYearId: string,
  label: string,
): Promise<string> => {
  const created = await budgetLine.insertOne({
    doc: {
      code: `BL-${label}`,
      title: `Budget ${label}`,
      totalAllocated: 1000,
      totalEncumbered: 100,
      totalSpent: 200,
      remainingBudget: 700,
    },
    relations: {
      fiscalYear: relation(fiscalYearId, { budgetLines: true }),
      organization: relation(organizationId, { budgetLines: true }),
    },
    projection: { _id: 1 },
  });

  return idOf(created);
};

const createInventory = async (
  unitId: string,
  hierarchy: Awaited<ReturnType<typeof createWareHierarchy>>,
  label: string,
): Promise<string> => {
  const created = await inventory.insertOne({
    doc: {
      quantity: 10,
      minQuantity: 2,
      maxQuantity: 20,
      location: `Shelf ${label}`,
    },
    relations: {
      unit: relation(unitId, { inventories: true }),
      ware: relation(hierarchy.wareId, { inventories: true }),
      wareModel: relation(hierarchy.wareModelId, { inventories: true }),
      wareGroup: relation(hierarchy.wareGroupId, { inventories: true }),
      wareClass: relation(hierarchy.wareClassId, { inventories: true }),
      wareType: relation(hierarchy.wareTypeId, { inventories: true }),
    },
    projection: { _id: 1 },
  });

  return idOf(created);
};

const createPurchasingRequest = async (options: {
  requesterId: string;
  unitId: string;
  organizationId: string;
  wareModelId: string;
  budgetLineId: string;
  label: string;
}): Promise<string> => {
  const created = await purchasingRequest.insertOne({
    doc: {
      title: `Request ${options.label}`,
      description: "Request description",
      quantity: 5,
      status: "Pending",
      currentStep: 1,
    },
    relations: {
      requester: relation(options.requesterId, { requests: true }),
      requestingUnit: relation(options.unitId, { purchaseRequests: true }),
      organization: relation(options.organizationId, {
        purchaseRequests: true,
      }),
      wareModel: relation(options.wareModelId, { purchasingRequests: true }),
      budgetLine: relation(options.budgetLineId, { purchasingRequests: true }),
    },
    projection: { _id: 1 },
  });

  return idOf(created);
};

const createLink = async (
  correspondenceId: string,
  createdById: string,
  entityType: string,
  entityId: string,
  snapshot?: Doc,
): Promise<string> => {
  const created = await correspondenceLink.insertOne({
    doc: {
      entityType,
      entityId,
      relation: "reference",
      autoCreated: false,
      snapshot,
    },
    relations: {
      correspondence: relation(correspondenceId, { links: true }),
      createdBy: relation(createdById, { createdCorrespondenceLinks: true }),
    },
    projection: { _id: 1 },
  });

  return idOf(created);
};

const actor = (
  userDoc: Doc,
  role: ActiveRole,
  unitIds: string[] = [],
  organizationIds: string[] = [],
): { activeRole: ActiveRole; user: IntegrationUser } => ({
  activeRole: role,
  user: {
    _id: userDoc._id,
    first_name: userDoc.first_name as string,
    last_name: userDoc.last_name as string,
    isGhost: false,
    features: (userDoc.features ?? []) as { feature: string }[],
    allowWareModelIds: userDoc.allowWareModelIds as string[] | undefined,
    units: unitIds.map((id) => ({ _id: id })),
    organizations: organizationIds.map((id) => ({ _id: id })),
  },
});

const dropTestDatabase = async (): Promise<void> => {
  const client = new MongoClient(MONGO_URI);
  await client.connect();
  await client.db(DB_NAME).dropDatabase();
  await client.close();
};

Deno.test("correspondence integration safe reads (integration)", async (t) => {
  await createCorrespondenceIndexes();

  const managerRole: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "Manager",
  };
  const employeeRole: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "Employee",
  };
  const unitHeadRole: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "UnitHead",
    scopeType: "unit",
    scopeId: "",
  };

  const managerDoc = await createUser({ label: "manager", role: managerRole });
  const organizationA = await createOrganization(idOf(managerDoc), "A");
  const organizationB = await createOrganization(idOf(managerDoc), "B");
  const unitA = await createUnit(organizationA, "A");
  const unitB = await createUnit(organizationB, "B");

  const authorDoc = await createUser({
    label: "author",
    role: employeeRole,
    features: ["canManageCorrespondence"],
    unitIds: [unitA],
    organizationIds: [organizationA],
  });
  const foreignDoc = await createUser({
    label: "foreign",
    role: employeeRole,
    unitIds: [unitB],
    organizationIds: [organizationB],
  });
  const restrictedDoc = await createUser({
    label: "restricted",
    role: employeeRole,
    unitIds: [unitA],
    organizationIds: [organizationA],
    allowWareModelIds: [String(new ObjectId())],
  });
  const unitHeadBDoc = await createUser({
    label: "unit-head-b",
    role: { ...unitHeadRole, scopeId: unitB },
    unitIds: [unitB],
    organizationIds: [organizationB],
  });

  const managerActor = actor(managerDoc, managerRole);
  const authorActor = actor(authorDoc, employeeRole, [unitA], [organizationA]);
  const foreignActor = actor(foreignDoc, employeeRole, [unitB], [
    organizationB,
  ]);
  const restrictedActor = actor(
    restrictedDoc,
    employeeRole,
    [unitA],
    [organizationA],
  );
  const unitHeadBActor = actor(
    unitHeadBDoc,
    { ...unitHeadRole, scopeId: unitB },
    [unitB],
    [organizationB],
  );

  try {
    const hierarchy = await createWareHierarchy(idOf(managerDoc), "A");
    const fiscalYearA = await createFiscalYear(organizationA, "A");
    const budgetLineA = await createBudgetLine(
      organizationA,
      fiscalYearA,
      "A",
    );
    const fiscalYearB = await createFiscalYear(organizationB, "B");
    const budgetLineB = await createBudgetLine(
      organizationB,
      fiscalYearB,
      "B",
    );
    const purchasingRequestId = await createPurchasingRequest({
      requesterId: idOf(authorDoc),
      unitId: unitA,
      organizationId: organizationA,
      wareModelId: hierarchy.wareModelId,
      budgetLineId: budgetLineA,
      label: "A",
    });
    const inventoryId = await createInventory(unitA, hierarchy, "A");

    const storeDoc = await store.insertOne({
      doc: {
        name: "Store A",
        status: "Confirmed",
        score: 4.5,
        bankName: "Secret Bank",
        shebaNumber: "IR000000000000000000000000",
      },
      projection: { _id: 1 },
    });
    const storeId = idOf(storeDoc);

    const correspondenceDoc = await createCorrespondence(authorActor, {
      organizationId: organizationA,
      direction: "internal",
      subject: "Integration correspondence",
      senderUnitId: unitA,
      ownerUnitId: unitA,
    }) as Doc;
    const correspondenceId = idOf(correspondenceDoc);

    await createLink(
      correspondenceId,
      idOf(authorDoc),
      "purchasingRequest",
      purchasingRequestId,
      { quantity: 5, status: "Pending" },
    );
    await createLink(
      correspondenceId,
      idOf(authorDoc),
      "budgetLine",
      budgetLineB,
      { totalAllocated: 1000 },
    );

    const secretDoc = await createCorrespondence(authorActor, {
      organizationId: organizationA,
      direction: "internal",
      confidentiality: "Secret",
      subject: "Secret correspondence",
      senderUnitId: unitA,
      ownerUnitId: unitA,
    }) as Doc;
    const secretId = idOf(secretDoc);

    await t.step(
      "purchasingRequest access allows manager and requester, denies foreign org",
      async () => {
        await assertLinkReadAccess(
          managerActor.activeRole,
          managerActor.user,
          "purchasingRequest",
          purchasingRequestId,
        );
        await assertLinkReadAccess(
          authorActor.activeRole,
          authorActor.user,
          "purchasingRequest",
          purchasingRequestId,
        );
        await assertRejects(
          () =>
            assertLinkReadAccess(
              foreignActor.activeRole,
              foreignActor.user,
              "purchasingRequest",
              purchasingRequestId,
            ),
          Error,
          "You cant do this",
        );
      },
    );

    await t.step(
      "inventory access uses unit scope",
      async () => {
        await assertLinkReadAccess(
          authorActor.activeRole,
          authorActor.user,
          "inventory",
          inventoryId,
        );
        await assertRejects(
          () =>
            assertLinkReadAccess(
              foreignActor.activeRole,
              foreignActor.user,
              "inventory",
              inventoryId,
            ),
          Error,
          "You cant do this",
        );
      },
    );

    await t.step(
      "wareModel access honors allow lists",
      async () => {
        await assertLinkReadAccess(
          authorActor.activeRole,
          authorActor.user,
          "wareModel",
          hierarchy.wareModelId,
        );
        await assertRejects(
          () =>
            assertLinkReadAccess(
              restrictedActor.activeRole,
              restrictedActor.user,
              "wareModel",
              hierarchy.wareModelId,
            ),
          Error,
          "You cant do this",
        );
      },
    );

    await t.step(
      "budgetLine access requires finance scope",
      async () => {
        await assertLinkReadAccess(
          managerActor.activeRole,
          managerActor.user,
          "budgetLine",
          budgetLineA,
        );
        await assertRejects(
          () =>
            assertLinkReadAccess(
              unitHeadBActor.activeRole,
              unitHeadBActor.user,
              "budgetLine",
              budgetLineA,
            ),
          Error,
          "You cant do this",
        );
      },
    );

    await t.step("store snapshot exposes only safe fields", async () => {
      const snapshot = await snapshotLinkedEntity("store", storeId);

      assertEquals(Object.keys(snapshot).sort(), ["name", "score", "status"]);
      assertEquals(snapshot.name, "Store A");
      assertEquals(snapshot.status, "Confirmed");
      assertEquals(snapshot.score, 4.5);
    });

    await t.step(
      "snapshotLinkedEntity returns safe subsets for PR and inventory",
      async () => {
        const requestSnapshot = await snapshotLinkedEntity(
          "purchasingRequest",
          purchasingRequestId,
        );

        assertEquals(requestSnapshot.status, "Pending");
        assertEquals(requestSnapshot.quantity, 5);
        assertEquals(
          (requestSnapshot.wareModel as Doc).name,
          "Model A",
        );
        assertEquals(
          (requestSnapshot.budgetLine as Doc).title,
          "Budget A",
        );
        assertEquals(
          (requestSnapshot.organization as Doc).name,
          "Integration Org A",
        );
        assert(!("history" in requestSnapshot));
        assert(!("requester" in requestSnapshot));

        const inventorySnapshot = await snapshotLinkedEntity(
          "inventory",
          inventoryId,
        );

        assertEquals(
          Object.keys(inventorySnapshot).sort(),
          ["location", "maxQuantity", "minQuantity", "quantity", "wareModel"],
        );
        assertEquals(
          (inventorySnapshot.wareModel as Doc).name,
          "Model A",
        );
      },
    );

    await t.step(
      "loadLinkedContext hides inaccessible links and summarises",
      async () => {
        const context = await loadLinkedContext(
          authorActor.activeRole,
          authorActor.user,
          correspondenceId,
        );

        assertEquals(context.summary, {
          total: 2,
          accessible: 1,
          inaccessible: 1,
        });

        const accessible = context.links.find(
          (link: LinkContextEntry) => link.entityId === purchasingRequestId,
        );
        assert(accessible);
        assertEquals(accessible.accessible, true);
        assertEquals((accessible.snapshot as Doc).quantity, 5);
        assertEquals((accessible.live as Doc).status, "Pending");

        const inaccessible = context.links.find(
          (link: LinkContextEntry) => link.entityId === budgetLineB,
        );
        assert(inaccessible);
        assertEquals(inaccessible.accessible, false);
        assert(!("snapshot" in inaccessible));
        assert(!("live" in inaccessible));
      },
    );

    await t.step(
      "Secret correspondence loads for manager and denies unrelated user",
      async () => {
        const managerContext = await loadLinkedContext(
          managerActor.activeRole,
          managerActor.user,
          secretId,
        );

        assertEquals(managerContext.summary, {
          total: 0,
          accessible: 0,
          inaccessible: 0,
        });

        await assertRejects(
          () =>
            loadLinkedContext(
              foreignActor.activeRole,
              foreignActor.user,
              secretId,
            ),
          Error,
          "You cant do this",
        );
      },
    );

    // Part B (createDraftPurchasingRequest) appends further steps here.
    assertEquals(typeof correspondence, "object");
  } finally {
    await dropTestDatabase();
  }
});
