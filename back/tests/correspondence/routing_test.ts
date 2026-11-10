/**
 * Integration tests for correspondence routing and assignment services.
 *
 * A throwaway database (lesanSatek_test_correspondence_routing_*) is used and
 * dropped afterwards. Services are exercised directly so the tests do not
 * depend on the Lesan HTTP/context layer.
 *
 * Run with: deno task test
 */
import { assert, assertEquals, assertRejects } from "@std/assert";
import { MongoClient, ObjectId } from "lesan";
import type { ActiveRole } from "../../utils/authzPolicy.ts";
import type { CorrespondenceUser } from "../../src/correspondence/service.ts";

const RUN_ID = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const DB_NAME = `lesanSatek_test_correspondence_routing_${RUN_ID}`;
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
  deleteOne: (args: unknown) => Promise<unknown>;
};

const mod = await import("../../mod.ts") as unknown as {
  user: Model;
  organization: Model;
  unit: Model;
  correspondence: Model;
  correspondenceRouting: Model;
};

const { user, organization, unit, correspondence, correspondenceRouting } = mod;

const {
  createCorrespondence,
  registerCorrespondence,
  referCorrespondence,
  assignCorrespondence,
  getMyTasks,
  decideRouting,
  completeRouting,
  markRoutingRead,
  markOverdueRoutings,
  listRoutings,
  getRouting,
} = await import("../../src/correspondence/service.ts");

const { createCorrespondenceIndexes } = await import("../../models/mod.ts");

const idOf = (doc: Doc | null | undefined): string => String(doc?._id);

const createUser = async (options: {
  label: string;
  role: ActiveRole;
  features?: string[];
  unitIds?: string[];
  organizationIds?: string[];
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
      first_name: "Correspondence",
      last_name: options.label,
      gender: "Male",
      mobile: `0913${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`,
      email: `correspondence_routing_${options.label}_${RUN_ID}@example.com`,
      password: "not-used",
      isGhost: false,
      features: (options.features ?? []).map((feature) => ({ feature })),
      roles: [options.role],
    },
    relations,
    projection: { _id: 1, first_name: 1, last_name: 1, features: 1 },
  });

  return created as Doc;
};

const createOrganization = async (
  creatorId: string,
  label: string,
): Promise<string> => {
  const created = await organization.insertOne({
    doc: {
      name: `Routing Org ${label}`,
      enName: `Routing Org ${label}`,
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
      name: `Routing Unit ${label}`,
      enName: `Routing Unit ${label}`,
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

const actor = (
  userDoc: Doc,
  role: ActiveRole,
  unitIds: string[] = [],
  organizationIds: string[] = [],
): { activeRole: ActiveRole; user: CorrespondenceUser } => ({
  activeRole: role,
  user: {
    _id: userDoc._id,
    first_name: userDoc.first_name as string,
    last_name: userDoc.last_name as string,
    isGhost: false,
    features: (userDoc.features ?? []) as { feature: string }[],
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

Deno.test("correspondence routing services (integration)", async (t) => {
  await createCorrespondenceIndexes();

  const managerRole: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "Manager",
  };
  const employeeRole: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "Employee",
  };

  const managerDoc = await createUser({ label: "manager", role: managerRole });
  const organizationA = await createOrganization(idOf(managerDoc), "A");
  const organizationB = await createOrganization(idOf(managerDoc), "B");
  const unitA = await createUnit(organizationA, "A");
  const unitA2 = await createUnit(organizationA, "A2");
  const unitA3 = await createUnit(organizationA, "A3");
  const unitB = await createUnit(organizationB, "B");

  const features = [
    "canManageCorrespondence",
    "canDispatchCorrespondence",
    "canArchiveCorrespondence",
  ];

  const authorDoc = await createUser({
    label: "author",
    role: employeeRole,
    features,
    unitIds: [unitA],
    organizationIds: [organizationA],
  });
  const targetDoc = await createUser({
    label: "target",
    role: employeeRole,
    features,
    unitIds: [unitA2],
    organizationIds: [organizationA],
  });
  const unitMemberDoc = await createUser({
    label: "unit-member",
    role: employeeRole,
    features,
    unitIds: [unitA2],
    organizationIds: [organizationA],
  });
  const unrelatedDoc = await createUser({
    label: "unrelated",
    role: employeeRole,
    features,
    unitIds: [unitA3],
    organizationIds: [organizationA],
  });
  const foreignDoc = await createUser({
    label: "foreign",
    role: employeeRole,
    features,
    unitIds: [unitB],
    organizationIds: [organizationB],
  });

  const unitHeadRole: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "UnitHead",
    scopeType: "unit",
    scopeId: unitA2,
  };
  const unitHeadDoc = await createUser({
    label: "unit-head",
    role: unitHeadRole,
    features,
    unitIds: [unitA2],
    organizationIds: [organizationA],
  });

  const managerActor = actor(managerDoc, managerRole);
  const unitHeadActor = actor(
    unitHeadDoc,
    unitHeadRole,
    [unitA2],
    [organizationA],
  );
  const authorActor = actor(authorDoc, employeeRole, [unitA], [organizationA]);
  const targetActor = actor(targetDoc, employeeRole, [unitA2], [organizationA]);
  const unitMemberActor = actor(
    unitMemberDoc,
    employeeRole,
    [unitA2],
    [organizationA],
  );
  const unrelatedActor = actor(
    unrelatedDoc,
    employeeRole,
    [unitA3],
    [organizationA],
  );

  const createDraft = async (
    subject: string,
    recipients: Record<string, unknown>[] = [],
  ): Promise<Doc> =>
    await createCorrespondence(authorActor, {
      organizationId: organizationA,
      direction: "incoming",
      subject: `Routing ${subject} ${RUN_ID}`,
      senderUnitId: unitA,
      ownerUnitId: unitA,
      recipients,
    }) as Doc;

  const createRegistered = async (
    subject: string,
    recipients: Record<string, unknown>[] = [],
  ): Promise<Doc> => {
    const draft = await createDraft(subject, recipients);
    await registerCorrespondence(authorActor, { _id: idOf(draft) });
    return draft;
  };

  const routingRows = async (correspondenceId: string): Promise<Doc[]> => {
    const rows = await listRoutings(managerActor, { correspondenceId });
    return [...rows].sort(
      (left, right) => Number(left.sequence) - Number(right.sequence),
    );
  };

  try {
    await t.step("refer fans out to units, users, and cc targets", async () => {
      const doc = await createRegistered("fan-out");

      const referred = await referCorrespondence(authorActor, {
        _id: idOf(doc),
        comment: "Please handle",
        routings: [
          { toUnitId: unitA2 },
          { toUnitId: unitA2, toUserId: idOf(targetDoc) },
          {
            toUnitId: unitA,
            toUserId: idOf(targetDoc),
            isCc: true,
          },
        ],
      });

      assertEquals(referred?.status, "InProgress");
      const history = referred?.history as Doc[];
      assert(history.some((entry) => entry.action === "referred"));

      const rows = await routingRows(idOf(doc));
      assertEquals(rows.length, 3);

      assertEquals(rows[0].action, "refer");
      assertEquals(rows[0].status, "pending");
      assertEquals(rows[0].isBlocking, true);
      assertEquals(Number(rows[0].sequence), 1);
      assertEquals(idOf(rows[0].toUnit as Doc), unitA2);
      assert(!rows[0].toUser);

      assertEquals(rows[1].action, "refer");
      assertEquals(rows[1].status, "pending");
      assertEquals(Number(rows[1].sequence), 2);
      assertEquals(idOf(rows[1].toUnit as Doc), unitA2);
      assertEquals(idOf(rows[1].toUser as Doc), idOf(targetDoc));

      assertEquals(rows[2].action, "cc");
      assertEquals(rows[2].status, "done");
      assertEquals(rows[2].isBlocking, false);
      assertEquals(Number(rows[2].sequence), 3);

      for (const row of rows) {
        assertEquals(idOf(row.correspondence as Doc), idOf(doc));
        assertEquals(idOf(row.fromUnit as Doc), unitA);
        assertEquals(idOf(row.fromUser as Doc), idOf(authorDoc));
      }
    });

    await t.step(
      "refer rejects foreign targets before creating any row",
      async () => {
        const doc = await createRegistered("foreign-target");
        const before = await correspondenceRouting.countDocument({
          filters: { "correspondence._id": new ObjectId(idOf(doc)) },
        });

        await assertRejects(
          async () =>
            await referCorrespondence(authorActor, {
              _id: idOf(doc),
              routings: [
                { toUnitId: unitA2 },
                { toUnitId: unitB },
              ],
            }),
          Error,
        );

        await assertRejects(
          async () =>
            await referCorrespondence(authorActor, {
              _id: idOf(doc),
              routings: [
                { toUnitId: unitA2 },
                { toUnitId: unitA2, toUserId: idOf(foreignDoc) },
              ],
            }),
          Error,
        );

        const after = await correspondenceRouting.countDocument({
          filters: { "correspondence._id": new ObjectId(idOf(doc)) },
        });
        assertEquals(after, before);
      },
    );

    await t.step(
      "refer rejects malformed target ids before creating any row",
      async () => {
        const doc = await createRegistered("malformed-target");
        const before = await correspondenceRouting.countDocument({
          filters: { "correspondence._id": new ObjectId(idOf(doc)) },
        });

        await assertRejects(
          async () =>
            await referCorrespondence(authorActor, {
              _id: idOf(doc),
              routings: [
                { toUnitId: unitA2 },
                { toUnitId: "" },
              ],
            }),
          Error,
        );

        await assertRejects(
          async () =>
            await referCorrespondence(authorActor, {
              _id: idOf(doc),
              routings: [
                { toUnitId: unitA2 },
                { toUnitId: unitA2, toUserId: "" },
              ],
            }),
          Error,
        );

        const after = await correspondenceRouting.countDocument({
          filters: { "correspondence._id": new ObjectId(idOf(doc)) },
        });
        assertEquals(after, before);
      },
    );

    await t.step(
      "decide is limited to the target user or target unit",
      async () => {
        const doc = await createRegistered("decide-auth");
        await referCorrespondence(authorActor, {
          _id: idOf(doc),
          routings: [{ toUnitId: unitA2, toUserId: idOf(targetDoc) }],
        });
        const [row] = await routingRows(idOf(doc));

        await assertRejects(
          async () =>
            await decideRouting(unrelatedActor, {
              _id: idOf(row),
              decision: "approve",
            }),
          Error,
        );

        await assertRejects(
          async () =>
            await decideRouting(authorActor, {
              _id: idOf(row),
              decision: "approve",
            }),
          Error,
        );

        const decided = await decideRouting(targetActor, {
          _id: idOf(row),
          decision: "approve",
          comment: "Approved",
        });
        assertEquals(decided?.status, "done");
        assert(decided?.decidedAt);

        const unitDoc = await createRegistered("decide-unit");
        await referCorrespondence(authorActor, {
          _id: idOf(unitDoc),
          routings: [{ toUnitId: unitA2 }],
        });
        const [unitRow] = await routingRows(idOf(unitDoc));

        const unitDecided = await decideRouting(unitMemberActor, {
          _id: idOf(unitRow),
          decision: "approve",
        });
        assertEquals(unitDecided?.status, "done");
      },
    );

    await t.step(
      "UnitHead of the routing target unit can get, list, and decide",
      async () => {
        const doc = await createRegistered("unit-head-target");
        await referCorrespondence(authorActor, {
          _id: idOf(doc),
          routings: [{ toUnitId: unitA2 }],
        });
        const [row] = await routingRows(idOf(doc));

        const fetched = await getRouting(unitHeadActor, { _id: idOf(row) });
        assertEquals(idOf(fetched), idOf(row));

        const unitHeadTasks = (await getMyTasks(unitHeadActor)).filter(
          (task) => idOf(task.correspondence as Doc) === idOf(doc),
        );
        assertEquals(unitHeadTasks.map((task) => idOf(task)), [idOf(row)]);

        const listed = await listRoutings(unitHeadActor, {
          correspondenceId: idOf(doc),
        });
        assertEquals(listed.map((listing) => idOf(listing)), [idOf(row)]);

        const decided = await decideRouting(unitHeadActor, {
          _id: idOf(row),
          decision: "approve",
        });
        assertEquals(decided?.status, "done");
      },
    );

    await t.step(
      "blocking completion gates correspondence completion",
      async () => {
        const doc = await createRegistered("blocking");
        await referCorrespondence(authorActor, {
          _id: idOf(doc),
          routings: [
            { toUnitId: unitA2 },
            { toUnitId: unitA3 },
          ],
        });
        const rows = await routingRows(idOf(doc));

        await completeRouting(managerActor, { _id: idOf(rows[0]) });
        let current = await correspondence.findOne({
          filters: { _id: new ObjectId(idOf(doc)) },
        });
        assertEquals(current?.status, "InProgress");

        await completeRouting(managerActor, { _id: idOf(rows[1]) });
        current = await correspondence.findOne({
          filters: { _id: new ObjectId(idOf(doc)) },
        });
        assertEquals(current?.status, "Completed");
        const history = current?.history as Doc[];
        assertEquals(history[history.length - 1].action, "completed");

        const nonBlocking = await createRegistered("non-blocking");
        await referCorrespondence(authorActor, {
          _id: idOf(nonBlocking),
          routings: [{ toUnitId: unitA2, isBlocking: false, action: "review" }],
        });
        const [nonBlockingRow] = await routingRows(idOf(nonBlocking));
        await completeRouting(managerActor, { _id: idOf(nonBlockingRow) });
        current = await correspondence.findOne({
          filters: { _id: new ObjectId(idOf(nonBlocking)) },
        });
        assertEquals(current?.status, "InProgress");
        assert(current?.status !== "Completed");

        const rejectedDoc = await createRegistered("reject-blocking");
        await referCorrespondence(authorActor, {
          _id: idOf(rejectedDoc),
          routings: [{ toUnitId: unitA2 }],
        });
        const [rejectRow] = await routingRows(idOf(rejectedDoc));
        const rejected = await decideRouting(unitMemberActor, {
          _id: idOf(rejectRow),
          decision: "reject",
          comment: "Not acceptable",
        });
        assertEquals(rejected?.status, "rejected");

        current = await correspondence.findOne({
          filters: { _id: new ObjectId(idOf(rejectedDoc)) },
        });
        assertEquals(current?.status, "Rejected");
        const rejectedHistory = current?.history as Doc[];
        assertEquals(
          rejectedHistory[rejectedHistory.length - 1].action,
          "routing_rejected",
        );
      },
    );

    await t.step("getMyTasks scopes by user and unit", async () => {
      const doc = await createRegistered("my-tasks");
      await referCorrespondence(authorActor, {
        _id: idOf(doc),
        routings: [
          { toUnitId: unitA2 },
          { toUnitId: unitA2, toUserId: idOf(targetDoc) },
          { toUnitId: unitA3 },
          { toUnitId: unitA, toUserId: idOf(targetDoc), isCc: true },
        ],
      });

      const currentDocRows = await routingRows(idOf(doc));
      const targetTasks = (await getMyTasks(targetActor)).filter(
        (row) => idOf(row.correspondence as Doc) === idOf(doc),
      );
      assertEquals(
        targetTasks.map((row) => idOf(row)).sort(),
        currentDocRows.filter((row) => {
          const toUnit = idOf(row.toUnit as Doc);
          const toUser = idOf(row.toUser as Doc | undefined);
          return toUser === idOf(targetDoc) || toUnit === unitA2;
        }).map((row) => idOf(row)).sort(),
      );
      assert(targetTasks.every((row) => idOf(row.toUnit as Doc) !== unitA3));

      const ccTasks = await getMyTasks(targetActor, { action: "cc" });
      assert(ccTasks.length > 0);
      assert(ccTasks.every((row) => row.action === "cc"));

      const unrelatedTasks = (
        await getMyTasks(unrelatedActor, { status: "pending" })
      ).filter((row) => idOf(row.correspondence as Doc) === idOf(doc));
      assertEquals(unrelatedTasks.length, 1);
      assertEquals(idOf(unrelatedTasks[0].toUnit as Doc), unitA3);
    });

    await t.step("listRoutings applies the get projection", async () => {
      const doc = await createRegistered("projection");
      await referCorrespondence(authorActor, {
        _id: idOf(doc),
        routings: [{ toUnitId: unitA2 }],
      });

      const projected = await listRoutings(managerActor, {
        correspondenceId: idOf(doc),
        get: { _id: 1, status: 1 },
      });

      assertEquals(projected.length, 1);
      assertEquals(Object.keys(projected[0]).sort(), ["_id", "status"]);
      assertEquals(projected[0].status, "pending");
    });

    await t.step(
      "markOverdueRoutings flips past-due pending rows",
      async () => {
        const doc = await createRegistered("overdue");
        await referCorrespondence(authorActor, {
          _id: idOf(doc),
          routings: [
            {
              toUnitId: unitA2,
              toUserId: idOf(targetDoc),
              dueDate: new Date(Date.now() - 60_000),
            },
          ],
        });
        const [row] = await routingRows(idOf(doc));
        assertEquals(row.status, "pending");

        const flipped = await markOverdueRoutings();
        assert(flipped >= 1);

        const updated = await correspondenceRouting.findOne({
          filters: { _id: new ObjectId(idOf(row)) },
        });
        assertEquals(updated?.status, "overdue");

        const overdueTasks = await getMyTasks(targetActor, {
          status: "overdue",
        });
        assert(overdueTasks.some((task) => idOf(task) === idOf(row)));
      },
    );

    await t.step("assign validates both targets before mutating", async () => {
      const doc = await createRegistered("assign");

      await assertRejects(
        async () =>
          await assignCorrespondence(authorActor, {
            _id: idOf(doc),
            ownerUnitId: unitA2,
            assignedToId: idOf(foreignDoc),
          }),
        Error,
      );

      const before = await correspondence.findOne({
        filters: { _id: new ObjectId(idOf(doc)) },
      });
      assertEquals(idOf(before?.ownerUnit as Doc), unitA);

      const assigned = await assignCorrespondence(authorActor, {
        _id: idOf(doc),
        ownerUnitId: unitA2,
        assignedToId: idOf(targetDoc),
        comment: "Reassign",
      });
      assertEquals(idOf(assigned?.ownerUnit as Doc), unitA2);
      assertEquals(idOf(assigned?.assignedTo as Doc), idOf(targetDoc));
      const history = assigned?.history as Doc[];
      assertEquals(history[history.length - 1].action, "assigned");
    });

    await t.step(
      "markRead updates routing and correspondence read state",
      async () => {
        const doc = await createRegistered("read", [
          { kind: "to", userId: idOf(targetDoc), unitId: unitA2 },
        ]);
        await referCorrespondence(authorActor, {
          _id: idOf(doc),
          routings: [{ toUnitId: unitA2, toUserId: idOf(targetDoc) }],
        });
        const [row] = await routingRows(idOf(doc));

        const read = await markRoutingRead(targetActor, { _id: idOf(row) });
        assert(read?.readAt);
        assertEquals(read?.status, "in_progress");

        const correspondenceDoc = await correspondence.findOne({
          filters: { _id: new ObjectId(idOf(doc)) },
        });
        const readByUsers = correspondenceDoc?.readByUsers as Doc[];
        assert(readByUsers.some((entry) => idOf(entry) === idOf(targetDoc)));
        const readByUnits = correspondenceDoc?.readByUnits as Doc[];
        assert(readByUnits.some((entry) => idOf(entry) === unitA2));
        const recipients = correspondenceDoc?.recipients as Doc[];
        assert(recipients[0]?.readAt);
      },
    );

    await t.step(
      "markRead works for routing targets who are not recipients",
      async () => {
        const doc = await createRegistered("read-non-recipient");
        await referCorrespondence(authorActor, {
          _id: idOf(doc),
          routings: [{ toUnitId: unitA2, toUserId: idOf(targetDoc) }],
        });
        const [row] = await routingRows(idOf(doc));

        const read = await markRoutingRead(targetActor, { _id: idOf(row) });
        assert(read?.readAt);
        assertEquals(read?.status, "in_progress");

        const correspondenceDoc = await correspondence.findOne({
          filters: { _id: new ObjectId(idOf(doc)) },
        });
        const readByUsers = correspondenceDoc?.readByUsers as Doc[];
        assert(readByUsers.some((entry) => idOf(entry) === idOf(targetDoc)));
        const readByUnits = correspondenceDoc?.readByUnits as Doc[];
        assert(readByUnits.some((entry) => idOf(entry) === unitA2));
        const recipients = correspondenceDoc?.recipients as Doc[];
        assertEquals(recipients.length, 0);
      },
    );
  } finally {
    await dropTestDatabase();
  }
});
