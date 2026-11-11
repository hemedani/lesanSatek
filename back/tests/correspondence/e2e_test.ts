/**
 * End-to-end integration test for the correspondence lifecycle.
 *
 * A throwaway database (lesanSatek_test_correspondence_e2e_*) is used and
 * dropped afterwards. Services are exercised directly so the test walks the
 * full outgoing send path and the incoming receive/reply/thread path without
 * depending on the Lesan HTTP/context layer.
 *
 * Run with: deno task test
 */
import { assert, assertEquals, assertRejects } from "@std/assert";
import { MongoClient, ObjectId } from "lesan";
import type { ActiveRole } from "../../utils/authzPolicy.ts";
import type { CorrespondenceUser } from "../../src/correspondence/service.ts";

const RUN_ID = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const DB_NAME = `lesanSatek_test_correspondence_e2e_${RUN_ID}`;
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
  correspondenceNotification: Model;
};

const {
  user,
  organization,
  unit,
  correspondence,
  correspondenceRouting,
  correspondenceNotification,
} = mod;

const {
  addSignature,
  archiveCorrespondence,
  completeCorrespondence,
  createCorrespondence,
  decideRouting,
  getCorrespondenceThread,
  listRoutings,
  receiveCorrespondence,
  referCorrespondence,
  registerCorrespondence,
  replyToCorrespondence,
  sendCorrespondence,
  signCorrespondence,
  updateCorrespondence,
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
      mobile: `0912${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`,
      email: `correspondence_e2e_${options.label}_${RUN_ID}@example.com`,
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
      name: `E2E Org ${label}`,
      enName: `E2E Org ${label}`,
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
  headId?: string,
): Promise<string> => {
  const relations: Record<string, unknown> = {
    organization: {
      _ids: new ObjectId(organizationId),
      relatedRelations: { units: true },
    },
  };

  if (headId) {
    relations.head = {
      _ids: new ObjectId(headId),
      relatedRelations: { headedUnits: true },
    };
  }

  const created = await unit.insertOne({
    doc: {
      name: `E2E Unit ${label}`,
      enName: `E2E Unit ${label}`,
      type: "Administration",
      isActive: true,
    },
    relations,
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

const fetchCorrespondence = async (
  id: string,
): Promise<Doc | null> =>
  await correspondence.findOne({
    filters: { _id: new ObjectId(id) },
  });

const actionsOf = (doc: Doc | null | undefined): string[] =>
  ((doc?.history as Doc[] | undefined) ?? []).map((entry) =>
    String(entry.action)
  );

const lastActionOf = (doc: Doc | null | undefined): string => {
  const actions = actionsOf(doc);
  return actions[actions.length - 1] ?? "";
};

const assertPerformedShape = (entry: Doc): void => {
  const performed = entry.performed as Doc | undefined;
  assert(performed, "history entry is missing performed");
  assert(
    typeof performed.by === "string" && performed.by.length > 0,
    "history performed.by is missing",
  );
  assert(
    typeof performed.name === "string",
    "history performed.name is missing",
  );
  assert(
    performed.at instanceof Date,
    "history performed.at is not a Date",
  );
  const role = performed.role as Doc | undefined;
  assert(role, "history performed.role is missing");
  assert(
    typeof role.id === "string" && typeof role.name === "string",
    "history performed.role is malformed",
  );
};

const assertHistoryPerformed = (doc: Doc | null | undefined): void => {
  const history = (doc?.history as Doc[] | undefined) ?? [];
  assert(history.length > 0, "correspondence history is empty");
  for (const entry of history) assertPerformedShape(entry);
};

const sequenceOf = (number: string): number =>
  Number(number.slice(number.lastIndexOf("-") + 1));

const statusNotifications = async (
  correspondenceId: string,
  userId: string,
): Promise<string[]> => {
  const rows = await correspondenceNotification.find({
    filters: {
      "correspondence._id": new ObjectId(correspondenceId),
      "user._id": new ObjectId(userId),
    },
  }).toArray();

  return rows.map((row) =>
    String((row.payload as Doc | undefined)?.nextStatus ?? "")
  );
};

const countRoutingNotifications = async (
  routingId: string,
  userId: string,
): Promise<number> => {
  const rows = await correspondenceNotification.find({
    filters: {
      "routing._id": new ObjectId(routingId),
      "user._id": new ObjectId(userId),
    },
  }).toArray();

  return rows.length;
};

Deno.test("correspondence end-to-end lifecycle (integration)", async (t) => {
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

  const targetHead2Role: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "UnitHead",
    scopeType: "unit",
  };
  const targetHead3Role: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "UnitHead",
    scopeType: "unit",
  };

  const targetHead2Doc = await createUser({
    label: "target-head-2",
    role: targetHead2Role,
    organizationIds: [organizationA],
  });
  const targetHead3Doc = await createUser({
    label: "target-head-3",
    role: targetHead3Role,
    organizationIds: [organizationA],
  });

  const unitA = await createUnit(organizationA, "A");
  const unitA2 = await createUnit(
    organizationA,
    "A2",
    idOf(targetHead2Doc),
  );
  const unitA3 = await createUnit(
    organizationA,
    "A3",
    idOf(targetHead3Doc),
  );
  const unitB = await createUnit(organizationB, "B");

  targetHead2Role.scopeId = unitA2;
  targetHead3Role.scopeId = unitA3;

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
  const signerDoc = await createUser({
    label: "signer",
    role: employeeRole,
    unitIds: [unitA],
    organizationIds: [organizationA],
  });

  const managerActor = actor(managerDoc, managerRole);
  const authorActor = actor(authorDoc, employeeRole, [unitA], [organizationA]);
  const signerActor = actor(signerDoc, employeeRole, [unitA], [organizationA]);
  const targetHead2Actor = actor(
    targetHead2Doc,
    targetHead2Role,
    [unitA2],
    [organizationA],
  );
  const targetHead3Actor = actor(
    targetHead3Doc,
    targetHead3Role,
    [unitA3],
    [organizationA],
  );

  const authorId = idOf(authorDoc);
  const signerId = idOf(signerDoc);
  const targetHead3Id = idOf(targetHead3Doc);

  let outgoingId = "";
  let incomingId = "";
  let replyId = "";
  let outgoingNumber = "";
  let incomingNumber = "";
  let replyNumber = "";
  let outgoingSignatureId = "";
  let replySignatureId = "";

  try {
    await createCorrespondenceIndexes();

    await t.step("outgoing draft is created without a number", async () => {
      const draft = await createCorrespondence(authorActor, {
        organizationId: organizationA,
        direction: "outgoing",
        type: "letter",
        priority: "Urgent",
        confidentiality: "Internal",
        subject: "E2E outgoing A",
        content: "Outgoing body",
        senderUnitId: unitA,
        ownerUnitId: unitA,
      }) as Doc;

      outgoingId = idOf(draft);
      assertEquals(draft.status, "Draft");
      assertEquals(draft.direction, "outgoing");
      assertEquals(draft.number, undefined);

      const history = draft.history as Doc[];
      assertEquals(history[0].action, "created");
      assertPerformedShape(history[0]);
    });

    await t.step("outgoing registration allocates a number", async () => {
      const registered = await registerCorrespondence(authorActor, {
        _id: outgoingId,
      }) as Doc;

      assertEquals(registered.status, "Registered");
      outgoingNumber = String(registered.number);
      assert(
        /^OUT-\d{4}-\d{6}$/.test(outgoingNumber),
        `unexpected number ${outgoingNumber}`,
      );
      assert(registered.registeredAt);
      assertEquals(lastActionOf(registered), "registered");
      assertPerformedShape((registered.history as Doc[]).slice(-1)[0]);
    });

    await t.step("outgoing referral starts routing and notifies", async () => {
      const referred = await referCorrespondence(authorActor, {
        _id: outgoingId,
        comment: "Route the outgoing letter",
        routings: [
          { toUnitId: unitA2, action: "approve", isBlocking: true },
          { toUnitId: unitA3, action: "approve", isBlocking: true },
        ],
      }) as Doc;

      assertEquals(referred.status, "InProgress");
      assert(actionsOf(referred).includes("referred"));

      const rows = await listRoutings(authorActor, {
        correspondenceId: outgoingId,
      }) as Doc[];
      assertEquals(rows.length, 2);
      assert(rows.every((row) => row.status === "pending"));
      assert(rows.every((row) => row.isBlocking === true));
      assertEquals(rows.map((row) => Number(row.sequence)), [1, 2]);
      assert(
        rows.every((row) => row.action === "approve"),
        "routing action should be approve",
      );

      const toUnit2 = rows.find((row) => idOf(row.toUnit as Doc) === unitA2);
      const toUnit3 = rows.find((row) => idOf(row.toUnit as Doc) === unitA3);
      assert(toUnit2);
      assert(toUnit3);

      assert(
        await countRoutingNotifications(idOf(toUnit2), idOf(targetHead2Doc)) >
          0,
        "target unit head was not notified about routing",
      );
      assert(
        await countRoutingNotifications(idOf(toUnit3), targetHead3Id) > 0,
        "second target unit head was not notified about routing",
      );
    });

    await t.step(
      "one blocking decision keeps the outgoing letter in progress",
      async () => {
        const rows = await listRoutings(authorActor, {
          correspondenceId: outgoingId,
        }) as Doc[];
        const toUnit2 = rows.find((row) => idOf(row.toUnit as Doc) === unitA2);
        assert(toUnit2);

        const decided = await decideRouting(targetHead2Actor, {
          _id: idOf(toUnit2),
          decision: "approve",
          comment: "Approved by unit A2",
        }) as Doc;

        assertEquals(decided.status, "done");
        assert(decided.decidedAt);

        const current = await fetchCorrespondence(outgoingId);
        assertEquals(current?.status, "InProgress");
      },
    );

    await t.step(
      "signature request moves the letter to PendingSignature",
      async () => {
        const signature = await addSignature(authorActor, {
          correspondenceId: outgoingId,
          userId: signerId,
          role: "signer",
        }) as Doc;

        outgoingSignatureId = idOf(signature);
        assertEquals(signature.status, "pending");

        const current = await fetchCorrespondence(outgoingId);
        assertEquals(current?.status, "PendingSignature");
        assertEquals(lastActionOf(current), "signature_requested");

        const rows = await correspondenceNotification.find({
          filters: {
            "user._id": new ObjectId(signerId),
            dedupeKey: `signature:${outgoingSignatureId}:${signerId}`,
          },
        }).toArray();
        assertEquals(rows.length, 1);
      },
    );

    await t.step(
      "the last blocking decision does not complete a pending signature",
      async () => {
        const rows = await listRoutings(authorActor, {
          correspondenceId: outgoingId,
        }) as Doc[];
        const toUnit3 = rows.find((row) => idOf(row.toUnit as Doc) === unitA3);
        assert(toUnit3);

        const decided = await decideRouting(targetHead3Actor, {
          _id: idOf(toUnit3),
          decision: "approve",
          comment: "Approved by unit A3",
        }) as Doc;

        assertEquals(decided.status, "done");
        assert(decided.decidedAt);

        const current = await fetchCorrespondence(outgoingId);
        assertEquals(current?.status, "PendingSignature");
      },
    );

    await t.step("signing approves the outgoing letter", async () => {
      const signed = await signCorrespondence(signerActor, {
        _id: outgoingSignatureId,
        comment: "Signed for dispatch",
      }) as Doc;

      assertEquals(signed.status, "signed");
      assert(signed.signedAt);
      assert(
        /^[a-f0-9]{64}$/.test(String(signed.signatureHash)),
        `unexpected signature hash ${signed.signatureHash}`,
      );

      const current = await fetchCorrespondence(outgoingId);
      assertEquals(current?.status, "Approved");
      assert(current?.approvedAt);
      assertEquals(lastActionOf(current), "signed");
    });

    await t.step("sending dispatches the outgoing letter", async () => {
      const sent = await sendCorrespondence(authorActor, {
        _id: outgoingId,
        note: "Dispatched to the recipient",
      }) as Doc;

      assertEquals(sent.status, "Sent");
      assert(sent.sentAt);
      assertEquals(lastActionOf(sent), "sent");

      const statuses = await statusNotifications(outgoingId, authorId);
      assert(statuses.includes("Registered"));
      assert(statuses.includes("InProgress"));
      assert(statuses.includes("PendingSignature"));
      assert(statuses.includes("Approved"));
      assert(statuses.includes("Sent"));
    });

    await t.step("outgoing letter completes and archives", async () => {
      const completed = await completeCorrespondence(authorActor, {
        _id: outgoingId,
        comment: "Closing outgoing A",
      }) as Doc;

      assertEquals(completed.status, "Completed");
      assert(completed.completedAt);
      assertEquals(lastActionOf(completed), "completed");

      const archived = await archiveCorrespondence(authorActor, {
        _id: outgoingId,
      }) as Doc;

      assertEquals(archived.status, "Archived");
      assert(archived.archivedAt);
      assertEquals(lastActionOf(archived), "archived");

      const updateError = await assertRejects(
        async () =>
          await updateCorrespondence(authorActor, {
            _id: outgoingId,
            subject: "Archived update",
          }),
        Error,
      );
      assert(/not editable/i.test(updateError.message));

      const replyError = await assertRejects(
        async () =>
          await replyToCorrespondence(authorActor, { _id: outgoingId }),
        Error,
      );
      assert(/archived or cancelled/i.test(replyError.message));

      const history = actionsOf(archived);
      for (
        const action of [
          "created",
          "registered",
          "referred",
          "signature_requested",
          "signed",
          "sent",
          "completed",
          "archived",
        ]
      ) {
        assert(history.includes(action), `history is missing ${action}`);
      }

      assertHistoryPerformed(archived);

      const statuses = await statusNotifications(outgoingId, authorId);
      assert(statuses.includes("Completed"));
      assert(statuses.includes("Archived"));
    });

    await t.step("incoming draft registers and is received", async () => {
      const draft = await createCorrespondence(authorActor, {
        organizationId: organizationA,
        direction: "incoming",
        type: "memorandum",
        priority: "High",
        confidentiality: "Internal",
        subject: "E2E incoming B",
        content: "Incoming body",
        senderUnitId: unitA,
        ownerUnitId: unitA,
      }) as Doc;

      incomingId = idOf(draft);
      assertEquals(draft.status, "Draft");
      assertEquals(draft.number, undefined);

      const registered = await registerCorrespondence(authorActor, {
        _id: incomingId,
      }) as Doc;

      assertEquals(registered.status, "Registered");
      incomingNumber = String(registered.number);
      assert(
        /^IN-\d{4}-\d{6}$/.test(incomingNumber),
        `unexpected number ${incomingNumber}`,
      );
      assert(registered.registeredAt);

      const received = await receiveCorrespondence(authorActor, {
        _id: incomingId,
        note: "Received incoming B",
      }) as Doc;

      assertEquals(received.status, "Received");
      assert(received.receivedAt);
      assertEquals(lastActionOf(received), "received");
    });

    await t.step("reply inherits thread metadata and registers", async () => {
      const reply = await replyToCorrespondence(authorActor, {
        _id: incomingId,
        content: "Reply body",
      }) as Doc;

      replyId = idOf(reply);
      assertEquals(reply.status, "Draft");
      assertEquals(reply.direction, "outgoing");
      assertEquals(reply.type, "memorandum");
      assertEquals(reply.priority, "High");
      assertEquals(reply.confidentiality, "Internal");
      assertEquals(idOf(reply.replyTo as Doc), incomingId);
      assertEquals(reply.threadKey, incomingId);
      assertEquals(reply.subject, "Re: E2E incoming B");

      const registered = await registerCorrespondence(authorActor, {
        _id: replyId,
      }) as Doc;

      assertEquals(registered.status, "Registered");
      replyNumber = String(registered.number);
      assert(
        /^OUT-\d{4}-\d{6}$/.test(replyNumber),
        `unexpected number ${replyNumber}`,
      );
      assertEquals(
        sequenceOf(replyNumber),
        sequenceOf(outgoingNumber) + 1,
        "outgoing numbers must be sequential and unique",
      );
      assert(replyNumber !== outgoingNumber);
    });

    await t.step(
      "reply routing, signature, and dispatch complete",
      async () => {
        const referred = await referCorrespondence(authorActor, {
          _id: replyId,
          comment: "Route the reply",
          routings: [{ toUnitId: unitA3, action: "approve", isBlocking: true }],
        }) as Doc;

        assertEquals(referred.status, "InProgress");

        const rows = await listRoutings(authorActor, {
          correspondenceId: replyId,
        }) as Doc[];
        assertEquals(rows.length, 1);
        assertEquals(rows[0].action, "approve");
        assertEquals(Number(rows[0].sequence), 1);
        assert(
          await countRoutingNotifications(idOf(rows[0]), targetHead3Id) > 0,
        );

        const signature = await addSignature(authorActor, {
          correspondenceId: replyId,
          userId: signerId,
          role: "signer",
        }) as Doc;

        replySignatureId = idOf(signature);
        assertEquals(
          (await fetchCorrespondence(replyId))?.status,
          "PendingSignature",
        );

        const decided = await decideRouting(targetHead3Actor, {
          _id: idOf(rows[0]),
          decision: "approve",
          comment: "Reply approved",
        }) as Doc;

        assertEquals(decided.status, "done");
        assert(decided.decidedAt);
        assertEquals(
          (await fetchCorrespondence(replyId))?.status,
          "PendingSignature",
        );

        const signed = await signCorrespondence(signerActor, {
          _id: replySignatureId,
        }) as Doc;

        assertEquals(signed.status, "signed");
        assert(signed.signedAt);
        assert(
          /^[a-f0-9]{64}$/.test(String(signed.signatureHash)),
          `unexpected reply signature hash ${signed.signatureHash}`,
        );
        assertEquals((await fetchCorrespondence(replyId))?.status, "Approved");

        const sent = await sendCorrespondence(authorActor, {
          _id: replyId,
          note: "Dispatch reply B",
        }) as Doc;

        assertEquals(sent.status, "Sent");
        assert(sent.sentAt);
        assertEquals(lastActionOf(sent), "sent");

        const original = await fetchCorrespondence(incomingId);
        assertEquals(original?.status, "Replied");
        assertEquals(lastActionOf(original), "replied");
        assertPerformedShape((original?.history as Doc[]).slice(-1)[0]);
      },
    );

    await t.step("thread is ordered and isolated", async () => {
      const thread = await getCorrespondenceThread(authorActor, {
        _id: incomingId,
        get: { _id: 1, subject: 1, threadKey: 1 },
      }) as Doc[];
      assertEquals(thread.map(idOf), [incomingId, replyId]);

      const reply = await fetchCorrespondence(replyId);
      assertEquals(reply?.threadKey, incomingId);

      const byKey = await getCorrespondenceThread(authorActor, {
        threadKey: incomingId,
        get: { _id: 1 },
      }) as Doc[];
      assertEquals(byKey.map(idOf), [incomingId, replyId]);

      const foreign = await createCorrespondence(managerActor, {
        organizationId: organizationB,
        direction: "internal",
        subject: "E2E foreign thread",
        content: "Foreign body",
        senderUnitId: unitB,
        ownerUnitId: unitB,
        threadKey: incomingId,
      }) as Doc;

      const unrelated = await createCorrespondence(authorActor, {
        organizationId: organizationA,
        direction: "internal",
        subject: "E2E unrelated thread",
        content: "Other body",
        senderUnitId: unitA,
        ownerUnitId: unitA,
        threadKey: `other-thread-${RUN_ID}`,
      }) as Doc;

      const scoped = await getCorrespondenceThread(authorActor, {
        _id: incomingId,
        get: { _id: 1 },
      }) as Doc[];
      assertEquals(scoped.map(idOf), [incomingId, replyId]);
      assert(!scoped.some((row) => idOf(row) === idOf(foreign)));
      assert(!scoped.some((row) => idOf(row) === idOf(unrelated)));
    });

    await t.step("incoming thread completes and archives", async () => {
      const completed = await completeCorrespondence(authorActor, {
        _id: incomingId,
        comment: "Closing incoming B",
      }) as Doc;

      assertEquals(completed.status, "Completed");
      assert(completed.completedAt);

      const archivedOriginal = await archiveCorrespondence(authorActor, {
        _id: incomingId,
      }) as Doc;
      assertEquals(archivedOriginal.status, "Archived");
      assert(archivedOriginal.archivedAt);
      assertEquals(lastActionOf(archivedOriginal), "archived");

      const archivedReply = await archiveCorrespondence(authorActor, {
        _id: replyId,
      }) as Doc;
      assertEquals(archivedReply.status, "Archived");
      assert(archivedReply.archivedAt);
      assertEquals(lastActionOf(archivedReply), "archived");

      const originalHistory = actionsOf(archivedOriginal);
      for (
        const action of [
          "created",
          "registered",
          "received",
          "replied",
          "completed",
          "archived",
        ]
      ) {
        assert(
          originalHistory.includes(action),
          `original history is missing ${action}`,
        );
      }

      const replyHistory = actionsOf(archivedReply);
      for (
        const action of [
          "created",
          "registered",
          "referred",
          "signature_requested",
          "signed",
          "sent",
          "archived",
        ]
      ) {
        assert(
          replyHistory.includes(action),
          `reply history is missing ${action}`,
        );
      }

      assertHistoryPerformed(archivedOriginal);
      assertHistoryPerformed(archivedReply);

      const statuses = await statusNotifications(incomingId, authorId);
      assert(statuses.includes("Registered"));
      assert(statuses.includes("Received"));
      assert(statuses.includes("Completed"));
      assert(statuses.includes("Archived"));

      const replyStatuses = await statusNotifications(replyId, authorId);
      assert(replyStatuses.includes("Registered"));
      assert(replyStatuses.includes("InProgress"));
      assert(replyStatuses.includes("PendingSignature"));
      assert(replyStatuses.includes("Approved"));
      assert(replyStatuses.includes("Sent"));
    });

    await t.step(
      "a single blocking routing approval auto-completes an isolated letter",
      async () => {
        const draft = await createCorrespondence(authorActor, {
          organizationId: organizationA,
          direction: "outgoing",
          type: "letter",
          priority: "Normal",
          confidentiality: "Internal",
          subject: "E2E isolated outgoing C",
          content: "Isolated outgoing body",
          senderUnitId: unitA,
          ownerUnitId: unitA,
        }) as Doc;

        const isolatedId = idOf(draft);

        const registered = await registerCorrespondence(authorActor, {
          _id: isolatedId,
        }) as Doc;
        assertEquals(registered.status, "Registered");
        assert(/^OUT-\d{4}-\d{6}$/.test(String(registered.number)));

        const referred = await referCorrespondence(authorActor, {
          _id: isolatedId,
          comment: "Route the isolated letter",
          routings: [
            { toUnitId: unitA2, action: "approve", isBlocking: true },
          ],
        }) as Doc;
        assertEquals(referred.status, "InProgress");

        const rows = await listRoutings(authorActor, {
          correspondenceId: isolatedId,
        }) as Doc[];
        assertEquals(rows.length, 1);
        assertEquals(rows[0].action, "approve");
        assertEquals(Number(rows[0].sequence), 1);

        const decided = await decideRouting(targetHead2Actor, {
          _id: idOf(rows[0]),
          decision: "approve",
          comment: "Isolated letter approved",
        }) as Doc;
        assertEquals(decided.status, "done");
        assert(decided.decidedAt);

        const completed = await fetchCorrespondence(isolatedId);
        assertEquals(completed?.status, "Completed");
        assert(completed?.completedAt);
        assertEquals(lastActionOf(completed), "completed");

        const last = (completed?.history as Doc[]).slice(-1)[0];
        const details = last.details as Doc | undefined;
        assertEquals(details?.source, "routing");

        const statuses = await statusNotifications(isolatedId, authorId);
        assert(statuses.includes("Completed"));
      },
    );

    await t.step("registered numbers stay unique and sequential", async () => {
      assertEquals(
        new Set([outgoingNumber, incomingNumber, replyNumber]).size,
        3,
      );
      assertEquals(sequenceOf(incomingNumber), 1);
      assertEquals(sequenceOf(outgoingNumber), 1);
      assertEquals(sequenceOf(replyNumber), 2);
      assert(/^IN-\d{4}-000001$/.test(incomingNumber));
      assert(/^OUT-\d{4}-000001$/.test(outgoingNumber));
      assert(/^OUT-\d{4}-000002$/.test(replyNumber));

      const routingRows = await correspondenceRouting.find({
        filters: {
          "correspondence._id": {
            $in: [new ObjectId(outgoingId), new ObjectId(replyId)],
          },
        },
      }).toArray();

      assertEquals(routingRows.length, 3);
      assert(routingRows.every((row) => row.status === "done"));
    });
  } finally {
    await dropTestDatabase();
  }
});
