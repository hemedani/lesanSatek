/**
 * Integration tests for correspondence lifecycle services against MongoDB.
 *
 * A throwaway database (lesanSatek_test_correspondence_lifecycle_*) is used and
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
const DB_NAME = `lesanSatek_test_correspondence_lifecycle_${RUN_ID}`;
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
  correspondenceCategory: Model;
  correspondenceTemplate: Model;
};

const {
  user,
  organization,
  unit,
  correspondence,
  correspondenceRouting,
  correspondenceCategory,
  correspondenceTemplate,
} = mod;

const {
  createCorrespondence,
  registerCorrespondence,
  sendCorrespondence,
  receiveCorrespondence,
  completeCorrespondence,
  archiveCorrespondence,
  cancelCorrespondence,
  markCorrespondenceRead,
  bulkCorrespondenceAction,
  replyToCorrespondence,
  getCorrespondenceThread,
  updateCorrespondenceRelations,
  loadCorrespondenceForActor,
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
      email: `correspondence_lifecycle_${options.label}_${RUN_ID}@example.com`,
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
      name: `Lifecycle Org ${label}`,
      enName: `Lifecycle Org ${label}`,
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
      name: `Lifecycle Unit ${label}`,
      enName: `Lifecycle Unit ${label}`,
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

const setStatus = async (id: string, status: string): Promise<void> => {
  await correspondence.findOneAndUpdate({
    filter: { _id: new ObjectId(id) },
    update: { $set: { status } },
  });
};

Deno.test("correspondence lifecycle services (integration)", async (t) => {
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
  const organizationC = await createOrganization(idOf(managerDoc), "C");
  const unitA = await createUnit(organizationA, "A");
  const unitA2 = await createUnit(organizationA, "A2");
  const unitC = await createUnit(organizationC, "C");

  const authorDoc = await createUser({
    label: "author",
    role: employeeRole,
    features: [
      "canManageCorrespondence",
      "canDispatchCorrespondence",
      "canArchiveCorrespondence",
    ],
    unitIds: [unitA],
    organizationIds: [organizationA],
  });
  const noDispatchDoc = await createUser({
    label: "no-dispatch",
    role: employeeRole,
    features: ["canManageCorrespondence"],
    unitIds: [unitA],
    organizationIds: [organizationA],
  });

  const managerActor = actor(managerDoc, managerRole);
  const authorActor = actor(authorDoc, employeeRole, [unitA], [organizationA]);
  const noDispatchActor = actor(
    noDispatchDoc,
    employeeRole,
    [unitA],
    [organizationA],
  );

  const createDraft = async (
    input: {
      direction?: "incoming" | "outgoing" | "internal";
      subject?: string;
      recipients?: Record<string, unknown>[];
      type?: string;
      priority?: string;
      confidentiality?: string;
      assignedToId?: string;
      categoryId?: string;
      templateId?: string;
      threadKey?: string;
    } = {},
  ): Promise<Doc> =>
    await createCorrespondence(authorActor, {
      organizationId: organizationA,
      direction: input.direction ?? "incoming",
      subject: input.subject ?? `Lifecycle ${RUN_ID}`,
      senderUnitId: unitA,
      ownerUnitId: unitA,
      recipients: input.recipients,
      type: input.type,
      priority: input.priority,
      confidentiality: input.confidentiality,
      assignedToId: input.assignedToId,
      categoryId: input.categoryId,
      templateId: input.templateId,
      threadKey: input.threadKey,
    }) as Doc;

  const threadCategoryId = idOf(
    await correspondenceCategory.insertOne({
      doc: {
        name: `Lifecycle Category ${RUN_ID}`,
        enName: `Lifecycle Category ${RUN_ID}`,
      },
      relations: {
        organization: {
          _ids: new ObjectId(organizationA),
          relatedRelations: { correspondenceCategories: true },
        },
        createdBy: {
          _ids: new ObjectId(idOf(managerDoc)),
          relatedRelations: { createdCorrespondenceCategories: true },
        },
      },
      projection: { _id: 1 },
    }),
  );

  const threadTemplateId = idOf(
    await correspondenceTemplate.insertOne({
      doc: {
        name: `Lifecycle Template ${RUN_ID}`,
        subjectTemplate: `Template Subject ${RUN_ID}`,
        bodyTemplate: "Template Body",
        direction: "incoming",
      },
      relations: {
        organization: {
          _ids: new ObjectId(organizationA),
          relatedRelations: { correspondenceTemplates: true },
        },
        createdBy: {
          _ids: new ObjectId(idOf(managerDoc)),
          relatedRelations: { createdCorrespondenceTemplates: true },
        },
      },
      projection: { _id: 1 },
    }),
  );

  const unitHeadRole: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "UnitHead",
    scopeType: "unit",
    scopeId: unitA,
  };

  try {
    await t.step(
      "register assigns a formatted number and records history",
      async () => {
        const draft = await createDraft({ direction: "incoming" });
        const registered = await registerCorrespondence(authorActor, {
          _id: idOf(draft),
        });

        assertEquals(registered?.status, "Registered");
        assert(
          /^IN-\d{4}-\d{6}$/.test(String(registered?.number)),
          `unexpected number ${registered?.number}`,
        );
        assert(registered?.registeredAt);

        const history = registered?.history as Doc[];
        assertEquals(history[history.length - 1].action, "registered");
      },
    );

    await t.step(
      "register keeps a manual number and rejects duplicates",
      async () => {
        const draft = await createDraft({ subject: "Manual register" });
        const registered = await registerCorrespondence(authorActor, {
          _id: idOf(draft),
          number: `MANUAL-REG-${RUN_ID}`,
        });

        assertEquals(registered?.number, `MANUAL-REG-${RUN_ID}`);

        const duplicate = await createDraft({ subject: "Manual duplicate" });
        await assertRejects(
          async () =>
            await registerCorrespondence(authorActor, {
              _id: idOf(duplicate),
              number: `MANUAL-REG-${RUN_ID}`,
            }),
          Error,
        );
      },
    );

    await t.step(
      "a manual register does not consume the auto sequence",
      async () => {
        const manualDoc = await createCorrespondence(managerActor, {
          organizationId: organizationC,
          direction: "incoming",
          subject: "Manual first",
          senderUnitId: unitC,
          ownerUnitId: unitC,
        }) as Doc;

        await registerCorrespondence(managerActor, {
          _id: idOf(manualDoc),
          number: `MANUAL-ORG-C-${RUN_ID}`,
        });

        const autoDoc = await createCorrespondence(managerActor, {
          organizationId: organizationC,
          direction: "incoming",
          subject: "Auto second",
          senderUnitId: unitC,
          ownerUnitId: unitC,
        }) as Doc;

        const registered = await registerCorrespondence(managerActor, {
          _id: idOf(autoDoc),
        });

        assert(
          String(registered?.number).endsWith("-000001"),
          `unexpected number ${registered?.number}`,
        );
      },
    );

    await t.step(
      "send rejects registered outgoing correspondence until Approved",
      async () => {
        const draft = await createDraft({ direction: "outgoing" });
        const registered = await registerCorrespondence(authorActor, {
          _id: idOf(draft),
        });
        assertEquals(registered?.status, "Registered");

        await assertRejects(
          async () =>
            await sendCorrespondence(authorActor, { _id: idOf(draft) }),
          Error,
        );

        await setStatus(idOf(draft), "Approved");
        const sent = await sendCorrespondence(authorActor, {
          _id: idOf(draft),
          note: "Dispatched",
        });

        assertEquals(sent?.status, "Sent");
        assert(sent?.sentAt);
        const sentHistory = sent?.history as Doc[];
        assertEquals(sentHistory[sentHistory.length - 1].action, "sent");

        const incoming = await createDraft({ direction: "incoming" });
        await setStatus(idOf(incoming), "Approved");
        await assertRejects(
          async () =>
            await sendCorrespondence(authorActor, { _id: idOf(incoming) }),
          Error,
        );
      },
    );

    await t.step(
      "send requires the dispatch feature for a participant",
      async () => {
        const draft = await createCorrespondence(noDispatchActor, {
          organizationId: organizationA,
          direction: "outgoing",
          subject: "No dispatch feature",
          senderUnitId: unitA,
          ownerUnitId: unitA,
        }) as Doc;
        await setStatus(idOf(draft), "Approved");

        await assertRejects(
          async () =>
            await sendCorrespondence(noDispatchActor, { _id: idOf(draft) }),
          Error,
        );

        noDispatchActor.user.features = [
          ...(noDispatchActor.user.features ?? []),
          { feature: "canDispatchCorrespondence" },
        ];

        const sent = await sendCorrespondence(noDispatchActor, {
          _id: idOf(draft),
        });
        assertEquals(sent?.status, "Sent");
      },
    );

    await t.step("receive accepts only incoming correspondence", async () => {
      const incoming = await createDraft({ direction: "incoming" });
      await registerCorrespondence(authorActor, { _id: idOf(incoming) });

      const received = await receiveCorrespondence(authorActor, {
        _id: idOf(incoming),
        note: "Acknowledged",
      });

      assertEquals(received?.status, "Received");
      assert(received?.receivedAt);
      const history = received?.history as Doc[];
      assertEquals(history[history.length - 1].action, "received");

      const outgoing = await createDraft({ direction: "outgoing" });
      await registerCorrespondence(authorActor, { _id: idOf(outgoing) });
      await assertRejects(
        async () =>
          await receiveCorrespondence(authorActor, { _id: idOf(outgoing) }),
        Error,
      );
    });

    let completedId = "";

    await t.step("complete respects blocking routings", async () => {
      const draft = await createDraft({
        direction: "incoming",
        subject: "Blocking routing",
      });
      await setStatus(idOf(draft), "InProgress");

      const routing = await correspondenceRouting.insertOne({
        doc: {
          action: "refer",
          status: "pending",
          isBlocking: true,
        },
        relations: {
          correspondence: {
            _ids: new ObjectId(idOf(draft)),
            relatedRelations: { routings: true },
          },
          fromUnit: {
            _ids: new ObjectId(unitA),
            relatedRelations: { outgoingRoutings: true },
          },
          fromUser: {
            _ids: new ObjectId(idOf(authorDoc)),
            relatedRelations: { sentRoutings: true },
          },
          toUnit: {
            _ids: new ObjectId(unitA),
            relatedRelations: { incomingRoutings: true },
          },
        },
        projection: { _id: 1 },
      });

      await assertRejects(
        async () =>
          await completeCorrespondence(authorActor, {
            _id: idOf(draft),
            comment: "Not yet",
          }),
        Error,
      );

      await correspondenceRouting.findOneAndUpdate({
        filter: { _id: new ObjectId(idOf(routing)) },
        update: { $set: { status: "done" } },
      });

      const completed = await completeCorrespondence(authorActor, {
        _id: idOf(draft),
        comment: "Closing",
      });

      assertEquals(completed?.status, "Completed");
      assert(completed?.completedAt);
      const history = completed?.history as Doc[];
      assertEquals(history[history.length - 1].action, "completed");
      completedId = idOf(draft);
    });

    await t.step("archive completes the terminal lifecycle", async () => {
      const archived = await archiveCorrespondence(authorActor, {
        _id: completedId,
      });

      assertEquals(archived?.status, "Archived");
      assert(archived?.archivedAt);

      await assertRejects(
        async () =>
          await archiveCorrespondence(authorActor, { _id: completedId }),
        Error,
      );
    });

    await t.step("cancel records a required reason", async () => {
      const draft = await createDraft({ subject: "Cancel me" });
      await registerCorrespondence(authorActor, { _id: idOf(draft) });

      const cancelled = await cancelCorrespondence(authorActor, {
        _id: idOf(draft),
        reason: "Duplicate request",
      });

      assertEquals(cancelled?.status, "Cancelled");
      const history = cancelled?.history as Doc[];
      const last = history[history.length - 1];
      assertEquals(last.action, "cancelled");
      assertEquals((last.details as Doc).reason, "Duplicate request");

      const missingReason = await createDraft({ subject: "No reason" });
      await registerCorrespondence(authorActor, { _id: idOf(missingReason) });

      await assertRejects(
        async () =>
          await cancelCorrespondence(authorActor, {
            _id: idOf(missingReason),
            reason: "   ",
          }),
        Error,
      );
    });

    await t.step(
      "markRead records user, unit, and recipient read state",
      async () => {
        const draft = await createDraft({
          subject: "Read tracking",
          recipients: [
            {
              kind: "to",
              userId: idOf(authorDoc),
              unitId: unitA,
            },
          ],
        });

        const read = await markCorrespondenceRead(authorActor, {
          _id: idOf(draft),
        });

        const readByUsers = read?.readByUsers as Doc[];
        assert(
          readByUsers.some((entry) => idOf(entry) === idOf(authorDoc)),
          "author was not added to readByUsers",
        );

        const readByUnits = read?.readByUnits as Doc[];
        assert(
          readByUnits.some((entry) => idOf(entry) === unitA),
          "unit was not added to readByUnits",
        );

        const recipients = read?.recipients as Doc[];
        assert(recipients[0]?.readAt, "recipient readAt was not set");
      },
    );

    await t.step(
      "bulkAction returns partial success and never throws",
      async () => {
        const first = await createDraft({ subject: "Bulk archive one" });
        await registerCorrespondence(authorActor, { _id: idOf(first) });
        const second = await createDraft({ subject: "Bulk archive two" });
        await registerCorrespondence(authorActor, { _id: idOf(second) });

        const foreign = await createCorrespondence(managerActor, {
          organizationId: organizationC,
          direction: "incoming",
          subject: "Foreign bulk archive",
          senderUnitId: unitC,
          ownerUnitId: unitC,
        }) as Doc;
        await registerCorrespondence(managerActor, { _id: idOf(foreign) });

        const unknownId = new ObjectId().toHexString();

        const result = await bulkCorrespondenceAction(authorActor, {
          _ids: [idOf(first), idOf(foreign), unknownId, idOf(second)],
          action: "archive",
        });

        assertEquals(
          [...result.succeeded].sort(),
          [idOf(first), idOf(second)].sort(),
        );
        assertEquals(result.failed.length, 2);
        const failedIds = result.failed.map((failure) => failure._id).sort();
        assertEquals(failedIds, [idOf(foreign), unknownId].sort());
        assert(
          result.failed.every((failure) => typeof failure.error === "string"),
        );
      },
    );

    await t.step(
      "bulk assign validates every target before mutating",
      async () => {
        const draft = await createDraft({ subject: "Bulk assign validation" });
        const foreignUser = await createUser({
          label: "foreign-assignee",
          role: employeeRole,
          unitIds: [unitC],
          organizationIds: [organizationC],
        });

        const before = await correspondence.findOne({
          filters: { _id: new ObjectId(idOf(draft)) },
        });
        assertEquals(idOf(before?.ownerUnit as Doc), unitA);

        const rejected = await bulkCorrespondenceAction(authorActor, {
          _ids: [idOf(draft)],
          action: "assign",
          payload: {
            ownerUnitId: unitA2,
            assignedToId: idOf(foreignUser),
          },
        });

        assertEquals(rejected.succeeded.length, 0);
        assertEquals(rejected.failed.length, 1);

        const unchanged = await correspondence.findOne({
          filters: { _id: new ObjectId(idOf(draft)) },
        });
        assertEquals(idOf(unchanged?.ownerUnit as Doc), unitA);

        const accepted = await bulkCorrespondenceAction(authorActor, {
          _ids: [idOf(draft)],
          action: "assign",
          payload: {
            ownerUnitId: unitA2,
            assignedToId: idOf(authorDoc),
          },
        });
        assertEquals(accepted.succeeded, [idOf(draft)]);

        const reassigned = await correspondence.findOne({
          filters: { _id: new ObjectId(idOf(draft)) },
        });
        assertEquals(idOf(reassigned?.ownerUnit as Doc), unitA2);
        assertEquals(idOf(reassigned?.assignedTo as Doc), idOf(authorDoc));
      },
    );

    let threadRootId = "";
    let threadReplyId = "";

    await t.step(
      "reply creates a Draft with inherited metadata and linkage",
      async () => {
        const original = await createDraft({
          direction: "incoming",
          subject: `Thread root ${RUN_ID}`,
          type: "memorandum",
          priority: "Urgent",
          confidentiality: "Confidential",
          assignedToId: idOf(authorDoc),
          categoryId: threadCategoryId,
          templateId: threadTemplateId,
        });
        threadRootId = idOf(original);

        const reply = await replyToCorrespondence(authorActor, {
          _id: threadRootId,
          content: "Reply body",
        }) as Doc;
        threadReplyId = idOf(reply);

        assertEquals(reply?.status, "Draft");
        assertEquals(reply?.direction, "outgoing");
        assertEquals(reply?.type, "memorandum");
        assertEquals(reply?.priority, "Urgent");
        assertEquals(reply?.confidentiality, "Confidential");
        assertEquals(reply?.type, original.type);
        assertEquals(reply?.priority, original.priority);
        assertEquals(reply?.confidentiality, original.confidentiality);
        assertEquals(idOf(reply?.assignedTo as Doc), idOf(authorDoc));
        assertEquals(idOf(reply?.category as Doc), threadCategoryId);
        assertEquals(idOf(reply?.template as Doc), threadTemplateId);
        assertEquals(idOf(reply?.replyTo as Doc), threadRootId);
        assertEquals(reply?.subject, `Re: ${String(original.subject)}`);
        assertEquals(reply?.threadKey, threadRootId);

        const refetchedOriginal = await correspondence.findOne({
          filters: { _id: new ObjectId(threadRootId) },
        });
        assertEquals(refetchedOriginal?.threadKey, threadRootId);

        const thread = await getCorrespondenceThread(authorActor, {
          _id: threadRootId,
          get: { _id: 1, subject: 1 },
        });
        assertEquals(
          thread.map((row) => idOf(row)),
          [threadRootId, threadReplyId],
        );

        const byKey = await getCorrespondenceThread(authorActor, {
          threadKey: threadRootId,
          get: { _id: 1 },
        });
        assertEquals(
          byKey.map((row) => idOf(row)),
          [threadRootId, threadReplyId],
        );
      },
    );

    await t.step(
      "reply reuses an existing threadKey and does not double the Re: prefix",
      async () => {
        const threadKey = `existing-thread-${RUN_ID}`;
        const original = await createDraft({
          direction: "incoming",
          subject: `Re: Already prefixed ${RUN_ID}`,
          threadKey,
        });
        const reply = await replyToCorrespondence(authorActor, {
          _id: idOf(original),
        }) as Doc;

        assertEquals(reply?.threadKey, threadKey);
        assertEquals(reply?.subject, `Re: Already prefixed ${RUN_ID}`);

        const thread = await getCorrespondenceThread(authorActor, {
          threadKey,
          get: { _id: 1 },
        });
        assertEquals(
          thread.map((row) => idOf(row)),
          [idOf(original), idOf(reply)],
        );
      },
    );

    await t.step(
      "sending a reply marks the original Replied with history",
      async () => {
        await setStatus(threadRootId, "Received");
        await setStatus(threadReplyId, "Approved");

        const sent = await sendCorrespondence(authorActor, {
          _id: threadReplyId,
        });
        assertEquals(sent?.status, "Sent");

        const original = await correspondence.findOne({
          filters: { _id: new ObjectId(threadRootId) },
        });
        assertEquals(original?.status, "Replied");
        const history = original?.history as Doc[];
        assertEquals(history[history.length - 1].action, "replied");
        assert(!original?.completedAt);
        assert(!original?.archivedAt);
      },
    );

    await t.step(
      "sending a reply leaves non-transitionable Registered originals intact",
      async () => {
        const original = await createDraft({
          direction: "incoming",
          subject: `Registered root ${RUN_ID}`,
        });
        await registerCorrespondence(authorActor, { _id: idOf(original) });

        const reply = await replyToCorrespondence(authorActor, {
          _id: idOf(original),
        }) as Doc;
        await setStatus(idOf(reply), "Approved");

        const sent = await sendCorrespondence(authorActor, {
          _id: idOf(reply),
        });
        assertEquals(sent?.status, "Sent");

        const refetched = await correspondence.findOne({
          filters: { _id: new ObjectId(idOf(original)) },
        });
        assertEquals(refetched?.status, "Registered");
        const history = refetched?.history as Doc[];
        assert(!history.some((entry) => entry.action === "replied"));
      },
    );

    await t.step(
      "sending a reply leaves originals archived after the reply archived",
      async () => {
        const original = await createDraft({
          direction: "incoming",
          subject: `Archived after reply ${RUN_ID}`,
        });
        const reply = await replyToCorrespondence(authorActor, {
          _id: idOf(original),
        }) as Doc;
        await setStatus(idOf(original), "Archived");
        await setStatus(idOf(reply), "Approved");

        await sendCorrespondence(authorActor, { _id: idOf(reply) });

        const refetched = await correspondence.findOne({
          filters: { _id: new ObjectId(idOf(original)) },
        });
        assertEquals(refetched?.status, "Archived");
        const history = refetched?.history as Doc[];
        assert(!history.some((entry) => entry.action === "replied"));
      },
    );

    await t.step(
      "sending a reply preserves completedAt and archivedAt timestamps",
      async () => {
        const original = await createDraft({
          direction: "incoming",
          subject: `Timestamps root ${RUN_ID}`,
        });
        const reply = await replyToCorrespondence(authorActor, {
          _id: idOf(original),
        }) as Doc;

        const completedAt = new Date("2020-01-02T03:04:05.000Z");
        const archivedAt = new Date("2020-02-03T04:05:06.000Z");
        await correspondence.findOneAndUpdate({
          filter: { _id: new ObjectId(idOf(original)) },
          update: {
            $set: { status: "Received", completedAt, archivedAt },
          },
        });
        await setStatus(idOf(reply), "Approved");

        await sendCorrespondence(authorActor, { _id: idOf(reply) });

        const refetched = await correspondence.findOne({
          filters: { _id: new ObjectId(idOf(original)) },
        });
        assertEquals(refetched?.status, "Replied");
        assertEquals(
          new Date(refetched?.completedAt as Date).getTime(),
          completedAt.getTime(),
        );
        assertEquals(
          new Date(refetched?.archivedAt as Date).getTime(),
          archivedAt.getTime(),
        );
      },
    );

    await t.step(
      "reply rejects archived or cancelled originals",
      async () => {
        const archived = await createDraft({
          subject: `Archived thread root ${RUN_ID}`,
        });
        await setStatus(idOf(archived), "Archived");
        await assertRejects(
          async () =>
            await replyToCorrespondence(authorActor, {
              _id: idOf(archived),
            }),
          Error,
        );

        const cancelled = await createDraft({
          subject: `Cancelled thread root ${RUN_ID}`,
        });
        await setStatus(idOf(cancelled), "Cancelled");
        await assertRejects(
          async () =>
            await replyToCorrespondence(authorActor, {
              _id: idOf(cancelled),
            }),
          Error,
        );
      },
    );

    await t.step(
      "reply allows named recipients to read but rejects their create scope",
      async () => {
        const foreignDoc = await createUser({
          label: "foreign-replier",
          role: employeeRole,
          features: ["canManageCorrespondence"],
          unitIds: [unitC],
          organizationIds: [organizationC],
        });
        const foreignActor = actor(
          foreignDoc,
          employeeRole,
          [unitC],
          [organizationC],
        );

        const foreignReadable = await createDraft({
          subject: `Foreign recipient ${RUN_ID}`,
          recipients: [
            { kind: "to", userId: idOf(foreignDoc), unitId: unitC },
          ],
        });
        const readable = await loadCorrespondenceForActor(
          foreignActor,
          idOf(foreignReadable),
        );
        assertEquals(idOf(readable), idOf(foreignReadable));
        await assertRejects(
          async () =>
            await replyToCorrespondence(foreignActor, {
              _id: idOf(foreignReadable),
            }),
          Error,
        );

        const siblingDoc = await createUser({
          label: "sibling-replier",
          role: employeeRole,
          features: ["canManageCorrespondence"],
          unitIds: [unitA2],
          organizationIds: [organizationA],
        });
        const siblingActor = actor(
          siblingDoc,
          employeeRole,
          [unitA2],
          [organizationA],
        );

        const siblingReadable = await createDraft({
          subject: `Sibling recipient ${RUN_ID}`,
          recipients: [
            { kind: "to", userId: idOf(siblingDoc), unitId: unitA2 },
          ],
        });
        const siblingLoaded = await loadCorrespondenceForActor(
          siblingActor,
          idOf(siblingReadable),
        );
        assertEquals(idOf(siblingLoaded), idOf(siblingReadable));
        await assertRejects(
          async () =>
            await replyToCorrespondence(siblingActor, {
              _id: idOf(siblingReadable),
            }),
          Error,
        );
      },
    );

    await t.step(
      "send cannot flip an original the actor cannot write via crafted replyTo",
      async () => {
        const unitHeadDoc = await createUser({
          label: "crafted-reply-unit-head",
          role: unitHeadRole,
          features: [
            "canManageCorrespondence",
            "canDispatchCorrespondence",
          ],
          unitIds: [unitA],
          organizationIds: [organizationA],
        });
        const unitHeadActor = actor(
          unitHeadDoc,
          unitHeadRole,
          [unitA],
          [organizationA],
        );

        const target = await createCorrespondence(managerActor, {
          organizationId: organizationA,
          direction: "incoming",
          subject: `Crafted target ${RUN_ID}`,
          senderUnitId: unitA2,
          ownerUnitId: unitA2,
        }) as Doc;
        await setStatus(idOf(target), "Received");

        const reply = await createCorrespondence(unitHeadActor, {
          organizationId: organizationA,
          direction: "outgoing",
          subject: `Crafted reply ${RUN_ID}`,
          senderUnitId: unitA,
          ownerUnitId: unitA,
        }) as Doc;
        await updateCorrespondenceRelations(unitHeadActor, {
          _id: idOf(reply),
          replyToId: idOf(target),
        });
        await setStatus(idOf(reply), "Approved");

        const sent = await sendCorrespondence(unitHeadActor, {
          _id: idOf(reply),
        });
        assertEquals(sent?.status, "Sent");

        const refetchedTarget = await correspondence.findOne({
          filters: { _id: new ObjectId(idOf(target)) },
        });
        assertEquals(refetchedTarget?.status, "Received");
        const history = refetchedTarget?.history as Doc[];
        assert(!history.some((entry) => entry.action === "replied"));
      },
    );
  } finally {
    await dropTestDatabase();
  }
});
