/**
 * Tests for correspondence event hooks in existing procurement/finance actions.
 *
 * A throwaway database (lesanSatek_test_correspondence_event_hooks_*) is used
 * and dropped afterwards. The helper is exercised directly, and one real
 * finance action (`budgetEncumbrance.add`) is invoked to prove the primary
 * mutation still succeeds when a matching or failing rule is present.
 *
 * Run with: deno task test
 */
import { assert, assertEquals } from "@std/assert";
import { MongoClient, ObjectId } from "lesan";
import type { ActiveRole } from "../../utils/authzPolicy.ts";
import type { CorrespondenceUser } from "../../src/correspondence/service.ts";

const RUN_ID = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const DB_NAME = `lesanSatek_test_correspondence_event_hooks_${RUN_ID}`;
const MONGO_URI = Deno.env.get("MONGO_URI") || "mongodb://127.0.0.1:27017/";

Deno.env.set("MONGO_DB", DB_NAME);
Deno.env.set("APP_PORT", "0");
Deno.env.set("ENV", "test");

type Doc = Record<string, unknown>;
type Model = {
  insertOne: (args: unknown) => Promise<Doc | null>;
  findOne: (args: unknown) => Promise<Doc | null>;
  findOneAndUpdate: (args: unknown) => Promise<Doc | null>;
  find: (args: unknown) => { toArray: () => Promise<Doc[]> };
  countDocument: (args: unknown) => Promise<number>;
};

const mod = await import("../../mod.ts") as unknown as {
  coreApp: {
    contextFns: { setContext: (context: Record<string, unknown>) => void };
  };
  user: Model;
  organization: Model;
  unit: Model;
  fiscalYear: Model;
  budgetLine: Model;
  correspondence: Model;
  correspondenceLink: Model;
  correspondenceNotification: Model;
  budgetEncumbrance: Model;
  purchasingRequest: Model;
  wareType: Model;
  wareClass: Model;
  wareGroup: Model;
  wareModel: Model;
};

const {
  coreApp,
  user,
  organization,
  unit,
  fiscalYear,
  budgetLine,
  correspondence,
  correspondenceLink,
  correspondenceNotification,
  budgetEncumbrance,
  purchasingRequest,
  wareType,
  wareClass,
  wareGroup,
  wareModel,
} = mod;

const { addRule } = await import("../../src/correspondence/service.ts");
const { createCorrespondenceIndexes } = await import("../../models/mod.ts");
const { emitCorrespondenceEvent } = await import(
  "../../utils/correspondenceEvents.ts"
);
const { addFn: addBudgetEncumbrance } = await import(
  "../../src/budgetEncumbrance/add/add.fn.ts"
);

const idOf = (doc: Doc | null | undefined): string => String(doc?._id);

const correspondenceCount = (): Promise<number> =>
  correspondence.countDocument({ filter: {} });

const notificationCount = (): Promise<number> =>
  correspondenceNotification.countDocument({ filter: {} });

const createUser = async (label: string, role: ActiveRole): Promise<Doc> => {
  const created = await user.insertOne({
    doc: {
      first_name: "Event",
      last_name: label,
      gender: "Male",
      mobile: `0914${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`,
      email: `correspondence_events_${label}_${RUN_ID}@example.com`,
      password: "not-used",
      isGhost: false,
      features: [],
      roles: [role],
    },
    projection: { _id: 1, first_name: 1, last_name: 1 },
  });

  return created as Doc;
};

const loadUserForContext = async (userId: string): Promise<Doc> => {
  const doc = await user.findOne({
    filters: { _id: new ObjectId(userId) },
    projection: {
      _id: 1,
      first_name: 1,
      last_name: 1,
      isGhost: 1,
      features: 1,
      roles: 1,
      organizations: { _id: 1 },
      units: { _id: 1, organization: { _id: 1 } },
    },
  });

  return doc as Doc;
};

const createOrgMember = async (
  label: string,
  organizationId: string,
  role: ActiveRole,
): Promise<Doc> => {
  const created = await user.insertOne({
    doc: {
      first_name: "Event",
      last_name: label,
      gender: "Male",
      mobile: `0915${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`,
      email: `correspondence_events_${label}_${RUN_ID}@example.com`,
      password: "not-used",
      isGhost: false,
      features: [],
      roles: [role],
    },
    relations: {
      organizations: {
        _ids: [new ObjectId(organizationId)],
        relatedRelations: { users: true },
      },
    },
    projection: { _id: 1, first_name: 1, last_name: 1 },
  });

  return created as Doc;
};

const createOrganization = async (
  creatorId: string,
  label: string,
): Promise<string> => {
  const created = await organization.insertOne({
    doc: {
      name: `Events Org ${label}`,
      enName: `Events Org ${label}`,
    },
    relations: {
      creator: {
        _ids: new ObjectId(creatorId),
        relatedRelations: { createdOrganizations: true },
      },
    },
    projection: { _id: 1 },
  });

  return idOf(created);
};

const createUnit = async (
  organizationId: string,
  label: string,
): Promise<string> => {
  const created = await unit.insertOne({
    doc: {
      name: `Events Unit ${label}`,
      enName: `Events Unit ${label}`,
      type: "Administration",
      isActive: true,
    },
    relations: {
      organization: {
        _ids: new ObjectId(organizationId),
        relatedRelations: { units: true },
      },
    },
    projection: { _id: 1 },
  });

  return idOf(created);
};

const createFiscalYear = async (organizationId: string): Promise<string> => {
  const created = await fiscalYear.insertOne({
    doc: {
      name: `Events FY ${RUN_ID}`,
      startDate: new Date("2026-01-01T00:00:00.000Z"),
      endDate: new Date("2026-12-31T23:59:59.000Z"),
      isActive: true,
      status: "open",
    },
    relations: {
      organization: {
        _ids: new ObjectId(organizationId),
        relatedRelations: { fiscalYears: true },
      },
    },
    projection: { _id: 1 },
  });

  return idOf(created);
};

const createBudgetLine = async (
  organizationId: string,
  yearId: string,
  label: string,
): Promise<string> => {
  const created = await budgetLine.insertOne({
    doc: {
      code: `EVT-${label}-${RUN_ID}`,
      title: `Events Budget ${label}`,
      totalAllocated: 10000,
      totalEncumbered: 0,
      totalSpent: 0,
      remainingBudget: 10000,
    },
    relations: {
      fiscalYear: {
        _ids: new ObjectId(yearId),
        relatedRelations: { budgetLines: true },
      },
      organization: {
        _ids: new ObjectId(organizationId),
        relatedRelations: { budgetLines: true },
      },
    },
    projection: { _id: 1 },
  });

  return idOf(created);
};

const createWareModel = async (
  creatorId: string,
  label: string,
): Promise<string> => {
  const typeDoc = await wareType.insertOne({
    doc: { name: `Events Type ${label}`, enName: `Events Type ${label}` },
    relations: {
      creator: {
        _ids: new ObjectId(creatorId),
        relatedRelations: {},
      },
    },
    projection: { _id: 1 },
  });
  const wareTypeId = idOf(typeDoc);

  const classDoc = await wareClass.insertOne({
    doc: { name: `Events Class ${label}`, enName: `Events Class ${label}` },
    relations: {
      creator: {
        _ids: new ObjectId(creatorId),
        relatedRelations: {},
      },
      wareType: {
        _ids: new ObjectId(wareTypeId),
        relatedRelations: { wareClasses: true },
      },
    },
    projection: { _id: 1 },
  });
  const wareClassId = idOf(classDoc);

  const groupDoc = await wareGroup.insertOne({
    doc: { name: `Events Group ${label}`, enName: `Events Group ${label}` },
    relations: {
      creator: {
        _ids: new ObjectId(creatorId),
        relatedRelations: {},
      },
      wareType: {
        _ids: new ObjectId(wareTypeId),
        relatedRelations: { wareGroups: true },
      },
    },
    projection: { _id: 1 },
  });
  const wareGroupId = idOf(groupDoc);

  const modelDoc = await wareModel.insertOne({
    doc: { name: `Events Model ${label}`, enName: `Events Model ${label}` },
    relations: {
      creator: {
        _ids: new ObjectId(creatorId),
        relatedRelations: {},
      },
      wareType: {
        _ids: new ObjectId(wareTypeId),
        relatedRelations: { wareModels: true },
      },
      wareClass: {
        _ids: new ObjectId(wareClassId),
        relatedRelations: { wareModels: true },
      },
      wareGroup: {
        _ids: new ObjectId(wareGroupId),
        relatedRelations: { wareModels: true },
      },
    },
    projection: { _id: 1 },
  });

  return idOf(modelDoc);
};

const createPurchasingRequest = async (input: {
  organizationId: string;
  unitId: string;
  requesterId: string;
  wareModelId: string;
  title: string;
}): Promise<string> => {
  const created = await purchasingRequest.insertOne({
    doc: {
      title: input.title,
      description: "Event hook purchasing request",
      quantity: 1,
      status: "Pending",
    },
    relations: {
      organization: {
        _ids: new ObjectId(input.organizationId),
        relatedRelations: { purchasingRequests: true },
      },
      requestingUnit: {
        _ids: new ObjectId(input.unitId),
        relatedRelations: { purchasingRequests: true },
      },
      requester: {
        _ids: new ObjectId(input.requesterId),
        relatedRelations: { requests: true },
      },
      wareModel: {
        _ids: new ObjectId(input.wareModelId),
        relatedRelations: { purchasingRequests: true },
      },
    },
    projection: { _id: 1 },
  });

  return idOf(created);
};

const actorFor = (
  userDoc: Doc,
  role: ActiveRole,
  unitId?: string,
  organizationId?: string,
): { activeRole: ActiveRole; user: CorrespondenceUser } => ({
  activeRole: role,
  user: {
    _id: userDoc._id,
    first_name: userDoc.first_name as string,
    last_name: userDoc.last_name as string,
    isGhost: false,
    features: [],
    units: unitId ? [{ _id: unitId }] : [],
    organizations: organizationId ? [{ _id: organizationId }] : [],
  },
});

const addEventRule = async (
  managerActor: { activeRole: ActiveRole; user: CorrespondenceUser },
  input: {
    organizationId: string;
    name: string;
    event: string;
    actionType: string;
    params?: Record<string, unknown>;
  },
) =>
  await addRule(managerActor, {
    organizationId: input.organizationId,
    name: input.name,
    trigger: "on_event",
    priority: 1,
    conditions: [{
      field: "event",
      operator: "equals",
      value: input.event,
    }],
    actions: [{
      type: input.actionType,
      ...(input.params ? { params: input.params } : {}),
    }],
  });

const dropTestDatabase = async (): Promise<void> => {
  const client = new MongoClient(MONGO_URI);
  await client.connect();
  await client.db(DB_NAME).dropDatabase();
  await client.close();
};

Deno.test("correspondence event hooks only run for matching on_event rules", async (t) => {
  await createCorrespondenceIndexes();

  const managerRole: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "Manager",
  };
  const managerDoc = await createUser("manager", managerRole);
  const managerActor = actorFor(managerDoc, managerRole);

  const organizationA = await createOrganization(idOf(managerDoc), "A");
  const organizationB = await createOrganization(idOf(managerDoc), "B");
  const organizationC = await createOrganization(idOf(managerDoc), "C");
  const organizationD = await createOrganization(idOf(managerDoc), "D");

  const recipientDoc = await createOrgMember(
    "recipient",
    organizationA,
    { roleId: crypto.randomUUID(), name: "Employee" },
  );
  const unitA = await createUnit(organizationA, "A");
  const unitC = await createUnit(organizationC, "C");
  const unitD = await createUnit(organizationD, "D");
  const wareModelA = await createWareModel(idOf(managerDoc), "A");
  const prA = await createPurchasingRequest({
    organizationId: organizationA,
    unitId: unitA,
    requesterId: idOf(managerDoc),
    wareModelId: wareModelA,
    title: "Event hook test",
  });

  try {
    await t.step("no on_event rule is a no-op for every event", async () => {
      const beforeCorrespondence = await correspondenceCount();
      const beforeNotifications = await notificationCount();

      for (
        const event of [
          "purchasingRequest.submitted",
          "purchasingRequest.stepApproved",
          "purchasingRequest.stepRejected",
          "goodsReceipt.completed",
          "paymentOrder.paid",
          "budgetEncumbrance.reserved",
        ] as const
      ) {
        await emitCorrespondenceEvent({
          event,
          organizationId: organizationB,
          actorUserId: idOf(managerDoc),
        });
      }

      assertEquals(await correspondenceCount(), beforeCorrespondence);
      assertEquals(await notificationCount(), beforeNotifications);
    });

    await t.step(
      "matching on_event rule creates a linked Draft memo and notification",
      async () => {
        await addEventRule(managerActor, {
          organizationId: organizationA,
          name: "Notify on submitted",
          event: "purchasingRequest.submitted",
          actionType: "notify",
          params: {
            userIds: [idOf(recipientDoc)],
            title: "Request submitted",
          },
        });

        const beforeCorrespondence = await correspondenceCount();
        const beforeLinks = await correspondenceLink.countDocument({
          filter: {},
        });
        const beforeNotifications = await notificationCount();

        await emitCorrespondenceEvent({
          event: "purchasingRequest.submitted",
          organizationId: organizationA,
          actorUserId: idOf(managerDoc),
          actorUnitId: unitA,
          entityType: "purchasingRequest",
          entityId: prA,
          subject: "PR: Event hook test",
          summary: "Submitted through automation test",
          actor: actorFor(managerDoc, managerRole, unitA, organizationA),
        });

        assertEquals(await correspondenceCount(), beforeCorrespondence + 1);
        assert(
          (await notificationCount()) > beforeNotifications,
          "expected at least one notification",
        );
        assertEquals(
          await correspondenceLink.countDocument({ filter: {} }),
          beforeLinks + 1,
        );

        const memo = await correspondence.findOne({
          filters: { subject: "PR: Event hook test" },
        });
        assert(memo, "memo must exist");
        assertEquals(memo?.direction, "internal");
        assertEquals(memo?.type, "notification");
        assertEquals(memo?.status, "Draft");
        assertEquals(
          String((memo?.organization as Doc | undefined)?._id),
          organizationA,
        );

        const history = (memo?.history as Doc[] | undefined) ?? [];
        assert(
          !history.some((entry) => entry.action === "rule_error"),
          "rule actions must not fail",
        );

        const link = await correspondenceLink.findOne({
          filters: {
            "correspondence._id": new ObjectId(idOf(memo)),
            entityType: "purchasingRequest",
            entityId: prA,
          },
        });
        assert(link, "memo must be linked to the purchasing request");
        assertEquals(link?.relation, "related_to");
      },
    );

    await t.step(
      "rules do not fire across organizations",
      async () => {
        const beforeCorrespondence = await correspondenceCount();

        await emitCorrespondenceEvent({
          event: "purchasingRequest.submitted",
          organizationId: organizationB,
          actorUserId: idOf(managerDoc),
          subject: "PR: Cross-org memo",
          actor: actorFor(managerDoc, managerRole),
        });

        assertEquals(await correspondenceCount(), beforeCorrespondence);
      },
    );

    await t.step(
      "system actor fallback creates the memo without a caller actor",
      async () => {
        const beforeCorrespondence = await correspondenceCount();

        await emitCorrespondenceEvent({
          event: "purchasingRequest.submitted",
          organizationId: organizationA,
          actorUserId: idOf(managerDoc),
          actorUnitId: unitA,
          subject: "PR: System fallback memo",
        });

        assertEquals(await correspondenceCount(), beforeCorrespondence + 1);
        const memo = await correspondence.findOne({
          filters: { subject: "PR: System fallback memo" },
        });
        assert(memo, "fallback memo must exist");
      },
    );

    await t.step(
      "a failing rule action never throws and still creates the memo",
      async () => {
        await addEventRule(managerActor, {
          organizationId: organizationC,
          name: "Bad unit assignment",
          event: "purchasingRequest.submitted",
          actionType: "assign_unit",
          params: { unitId: String(new ObjectId()) },
        });

        const beforeCorrespondence = await correspondenceCount();

        await emitCorrespondenceEvent({
          event: "purchasingRequest.submitted",
          organizationId: organizationC,
          actorUserId: idOf(managerDoc),
          actorUnitId: unitC,
          subject: "PR: Bad rule memo",
          actor: actorFor(managerDoc, managerRole, unitC, organizationC),
        });

        assertEquals(await correspondenceCount(), beforeCorrespondence + 1);
        const memo = await correspondence.findOne({
          filters: { subject: "PR: Bad rule memo" },
        });
        assert(memo, "memo must exist even when a rule action fails");
      },
    );

    await t.step("environment kill switch disables the hook", async () => {
      await addEventRule(managerActor, {
        organizationId: organizationD,
        name: "Disabled by env",
        event: "purchasingRequest.submitted",
        actionType: "notify",
        params: { userIds: [idOf(managerDoc)] },
      });

      const beforeCorrespondence = await correspondenceCount();
      const beforeNotifications = await notificationCount();

      Deno.env.set("CORRESPONDENCE_EVENTS_ENABLED", "false");
      try {
        await emitCorrespondenceEvent({
          event: "purchasingRequest.submitted",
          organizationId: organizationD,
          actorUserId: idOf(managerDoc),
          actorUnitId: unitD,
          subject: "PR: Disabled memo",
          actor: actorFor(managerDoc, managerRole, unitD, organizationD),
        });
      } finally {
        Deno.env.delete("CORRESPONDENCE_EVENTS_ENABLED");
      }

      assertEquals(await correspondenceCount(), beforeCorrespondence);
      assertEquals(await notificationCount(), beforeNotifications);
    });

    await t.step(
      "real action succeeds with matching and failing rules",
      async () => {
        const organizationE = await createOrganization(idOf(managerDoc), "E");
        const organizationF = await createOrganization(idOf(managerDoc), "F");
        const yearE = await createFiscalYear(organizationE);
        const yearF = await createFiscalYear(organizationF);
        const budgetLineE = await createBudgetLine(organizationE, yearE, "E");
        const budgetLineF = await createBudgetLine(organizationF, yearF, "F");
        const managerContext = await loadUserForContext(idOf(managerDoc));

        await addEventRule(managerActor, {
          organizationId: organizationE,
          name: "Notify budget reservation",
          event: "budgetEncumbrance.reserved",
          actionType: "notify",
          params: { userIds: [idOf(managerDoc)] },
        });
        await addEventRule(managerActor, {
          organizationId: organizationF,
          name: "Bad budget rule",
          event: "budgetEncumbrance.reserved",
          actionType: "assign_unit",
          params: { unitId: String(new ObjectId()) },
        });

        const runAdd = async (
          budgetLineId: string,
          label: string,
        ) => {
          const set = {
            activeRoleId: managerRole.roleId,
            budgetLineId,
            amount: 100,
            description: `Action hook ${label}`,
            referenceType: "purchasingRequest",
            referenceId: String(new ObjectId()),
          };
          const get = { _id: 1, amount: 1, status: 1 };

          coreApp.contextFns.setContext({
            user: managerContext,
            body: { details: { set, get } },
          });

          return await addBudgetEncumbrance({
            details: { set, get },
          } as never);
        };

        const beforeE = await correspondenceCount();
        const resultE = await runAdd(budgetLineE, "E");
        assert(resultE, "primary budget encumbrance action must succeed");
        assertEquals(
          await correspondenceCount(),
          beforeE + 1,
          "matching rule must create a memo from the real action",
        );

        const lineE = await budgetLine.findOne({
          filters: { _id: new ObjectId(budgetLineE) },
        });
        assertEquals(lineE?.totalEncumbered, 100);

        const beforeF = await correspondenceCount();
        const resultF = await runAdd(budgetLineF, "F");
        assert(resultF, "primary action must succeed even with a bad rule");
        assertEquals(
          await correspondenceCount(),
          beforeF + 1,
          "failing rule must still leave the memo in place",
        );

        const lineF = await budgetLine.findOne({
          filters: { _id: new ObjectId(budgetLineF) },
        });
        assertEquals(lineF?.totalEncumbered, 100);

        const encumbranceCount = await budgetEncumbrance.countDocument({
          filter: {},
        });
        assert(encumbranceCount >= 2);
      },
    );

    await t.step(
      "every existing action hook file calls the helper",
      async () => {
        const root = new URL("../../", import.meta.url);
        const files = [
          "src/purchasingRequest/submit/submit.fn.ts",
          "src/stepApproval/submitDecision/submitDecision.fn.ts",
          "src/goodsReceipt/add/add.fn.ts",
          "src/paymentOrder/markPaid/markPaid.fn.ts",
          "src/budgetEncumbrance/add/add.fn.ts",
        ];

        for (const file of files) {
          const source = await Deno.readTextFile(new URL(file, root));
          assert(
            source.includes("emitCorrespondenceEvent("),
            `${file} must call emitCorrespondenceEvent`,
          );
        }
      },
    );
  } finally {
    await dropTestDatabase();
  }
});
