/**
 * Tests for correspondence notifications, scheduler, and view services.
 *
 * A throwaway database (lesanSatek_test_correspondence_notification_*) is used
 * and dropped afterwards. Services and utilities are exercised directly so the
 * tests do not depend on the Lesan HTTP/context layer.
 *
 * Run with: deno task test
 */
import { assert, assertEquals, assertRejects } from "@std/assert";
import { MongoClient, ObjectId } from "lesan";
import type { ActiveRole } from "../../utils/authzPolicy.ts";
import type { CorrespondenceUser } from "../../src/correspondence/service.ts";

const RUN_ID = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const DB_NAME = `lesanSatek_test_corr_notif_${RUN_ID}`;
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
  addRouting,
  addRule,
  addSignature,
  assignCorrespondence,
  countNotifications,
  createCorrespondence,
  dispatchCorrespondenceNotification,
  getCorrespondenceInbox,
  getCorrespondenceOutbox,
  getCorrespondenceStats,
  getCorrespondenceThread,
  getCorrespondenceTimeline,
  getNotification,
  linkEntity,
  listNotifications,
  markAllNotificationsRead,
  markCorrespondenceRead,
  markNotificationRead,
  registerCorrespondence,
  runCorrespondenceAutomationForActor,
  updateCorrespondence,
} = await import("../../src/correspondence/service.ts");

const {
  createCorrespondenceNotification,
  dispatchNotification,
  notificationAdapters,
  notifyRoutingCreated,
  notifySignatureRequested,
  notifyStatusChanged,
  notifyOverdue,
} = await import("../../utils/correspondenceNotifications.ts");

const { runCorrespondenceAutomation } = await import(
  "../../utils/correspondenceScheduler.ts"
);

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
      mobile: `0915${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`,
      email:
        `correspondence_notification_${options.label}_${RUN_ID}@example.com`,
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
      name: `Notification Org ${label}`,
      enName: `Notification Org ${label}`,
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
      name: `Notification Unit ${label}`,
      enName: `Notification Unit ${label}`,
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

const notificationKey = (userId: string, key: string): string =>
  `${key}:${userId}`;

Deno.test("correspondence notifications, scheduler, and views (integration)", async (t) => {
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

  const headDoc = await createUser({
    label: "head",
    role: employeeRole,
    organizationIds: [organizationA],
  });
  const authorDoc = await createUser({
    label: "author",
    role: employeeRole,
    features: ["canManageCorrespondence", "canViewCorrespondenceReports"],
    organizationIds: [organizationA],
  });
  const targetDoc = await createUser({
    label: "target",
    role: employeeRole,
    organizationIds: [organizationA],
  });
  const outsiderDoc = await createUser({
    label: "outsider",
    role: employeeRole,
    organizationIds: [organizationB],
  });

  const unitA = await createUnit(organizationA, "A", idOf(headDoc));
  const unitHead = await createUnit(organizationA, "Head", idOf(headDoc));
  const unitB = await createUnit(organizationB, "B", idOf(managerDoc));

  const filterDoc = await createUser({
    label: "filter",
    role: employeeRole,
    unitIds: [unitA],
    organizationIds: [organizationA],
  });
  const unitHeadRole: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "UnitHead",
    scopeType: "unit",
    scopeId: unitA,
  };
  const unitHeadDoc = await createUser({
    label: "unithead",
    role: unitHeadRole,
    features: ["canViewCorrespondenceReports"],
    unitIds: [unitA],
    organizationIds: [organizationA],
  });

  const managerActor = actor(managerDoc, managerRole);
  const authorActor = actor(authorDoc, employeeRole, [unitA], [organizationA]);
  const targetActor = actor(targetDoc, employeeRole, [unitA], [organizationA]);
  const filterActor = actor(filterDoc, employeeRole, [unitA], [organizationA]);
  const unitHeadActor = actor(
    unitHeadDoc,
    unitHeadRole,
    [unitA],
    [organizationA],
  );
  const outsiderActor = actor(
    outsiderDoc,
    employeeRole,
    [unitB],
    [organizationB],
  );

  const createDraft = async (
    subject: string,
    overrides: Record<string, unknown> = {},
  ): Promise<Doc> =>
    await createCorrespondence(authorActor, {
      organizationId: organizationA,
      direction: "incoming",
      subject,
      content: "Notification content",
      senderUnitId: unitA,
      ownerUnitId: unitA,
      ...overrides,
    }) as Doc;

  try {
    await t.step("dedupe keeps one row per user and key", async () => {
      const first = await createCorrespondenceNotification({
        userIds: [idOf(targetDoc)],
        title: "Dedupe",
        body: "Body",
        dedupeKey: `dedupe-${RUN_ID}`,
      });
      const second = await createCorrespondenceNotification({
        userIds: [idOf(targetDoc)],
        title: "Dedupe",
        body: "Body",
        dedupeKey: `dedupe-${RUN_ID}`,
      });
      const third = await createCorrespondenceNotification({
        userIds: [idOf(headDoc)],
        title: "Dedupe",
        body: "Body",
        dedupeKey: `dedupe-${RUN_ID}`,
      });

      assertEquals(first, 1);
      assertEquals(second, 0);
      assertEquals(third, 1);

      const rows = await correspondenceNotification.find({
        filters: {
          dedupeKey: {
            $in: [
              notificationKey(idOf(targetDoc), `dedupe-${RUN_ID}`),
              notificationKey(idOf(headDoc), `dedupe-${RUN_ID}`),
            ],
          },
        },
      }).toArray();
      assertEquals(rows.length, 2);
    });

    await t.step("in-app/email/sms dispatch to sent", async () => {
      const inApp = await createCorrespondenceNotification({
        userIds: [idOf(targetDoc)],
        title: "In app",
        body: "Body",
        dedupeKey: `in-app-${RUN_ID}`,
      });
      const email = await createCorrespondenceNotification({
        userIds: [idOf(targetDoc)],
        title: "Email",
        body: "Body",
        channel: "email",
        dedupeKey: `email-${RUN_ID}`,
      });
      const sms = await createCorrespondenceNotification({
        userIds: [idOf(targetDoc)],
        title: "SMS",
        body: "Body",
        channel: "sms",
        dedupeKey: `sms-${RUN_ID}`,
      });

      assertEquals([inApp, email, sms], [1, 2, 2]);

      const rows = await correspondenceNotification.find({
        filters: {
          "user._id": new ObjectId(idOf(targetDoc)),
          title: { $in: ["In app", "Email", "SMS"] },
        },
      }).toArray();

      const byTitle = (title: string) =>
        rows.filter((row) => row.title === title);
      for (const title of ["In app", "Email", "SMS"]) {
        const titleRows = byTitle(title);
        assert(
          titleRows.some((row) => row.channel === "in_app"),
          `${title} must always create an in-app row`,
        );
        for (const row of titleRows) {
          assertEquals(row.status, "sent");
          assert(row.sentAt);
        }
      }
      assert(byTitle("Email").some((row) => row.channel === "email"));
      assert(byTitle("SMS").some((row) => row.channel === "sms"));
    });

    await t.step(
      "routing and signature notifications reach their actors",
      async () => {
        const draft = await createDraft("Routing notification");
        await registerCorrespondence(authorActor, { _id: idOf(draft) });
        const routing = await addRouting(authorActor, {
          _id: idOf(draft),
          routing: {
            toUnitId: unitHead,
            toUserId: idOf(targetDoc),
            action: "approve",
          },
        });

        await notifyRoutingCreated(idOf(routing));

        const routingRows = await correspondenceNotification.find({
          filters: { "routing._id": new ObjectId(idOf(routing)) },
        }).toArray();
        const routingUsers = routingRows.map((row) =>
          String((row.user as Doc)?._id)
        );
        assert(routingUsers.includes(idOf(targetDoc)));
        assert(routingUsers.includes(idOf(headDoc)));

        const signatureDraft = await createDraft("Signature notification");
        await registerCorrespondence(authorActor, {
          _id: idOf(signatureDraft),
        });
        const signature = await addSignature(managerActor, {
          correspondenceId: idOf(signatureDraft),
          userId: idOf(targetDoc),
        });
        await notifySignatureRequested(idOf(signature));

        const signatureRows = await correspondenceNotification.find({
          filters: {
            "user._id": new ObjectId(idOf(targetDoc)),
            dedupeKey: `signature:${idOf(signature)}:${idOf(targetDoc)}`,
          },
        }).toArray();
        assertEquals(signatureRows.length, 1);
      },
    );

    await t.step("status changes notify the creator", async () => {
      const draft = await createDraft("Status notification");
      await registerCorrespondence(authorActor, { _id: idOf(draft) });
      await notifyStatusChanged(
        idOf(draft),
        "Draft",
        "Registered",
      );

      const rows = await correspondenceNotification.find({
        filters: {
          "correspondence._id": new ObjectId(idOf(draft)),
          "user._id": new ObjectId(idOf(authorDoc)),
          dedupeKey: `status:${idOf(draft)}:Registered:${idOf(authorDoc)}`,
        },
      }).toArray();
      assertEquals(rows.length, 1);
    });

    await t.step(
      "notification read ownership and dispatch guards",
      async () => {
        const created = await createCorrespondenceNotification({
          userIds: [idOf(targetDoc)],
          title: "Readable",
          body: "Body",
          dedupeKey: `read-${RUN_ID}`,
        });
        assertEquals(created, 1);

        const row = await correspondenceNotification.findOne({
          filters: {
            "user._id": new ObjectId(idOf(targetDoc)),
            title: "Readable",
          },
        });
        assert(row);

        const got = await getNotification(targetActor, { _id: idOf(row) });
        assertEquals(got?._id, row?._id);

        await assertRejects(
          async () =>
            await markNotificationRead(authorActor, { _id: idOf(row) }),
          Error,
          "You cant do this",
        );

        const marked = await markNotificationRead(targetActor, {
          _id: idOf(row),
        });
        assert(marked?.readAt);
        assertEquals(marked?.status, "read");

        const unread = await countNotifications(targetActor, { unread: true });
        assert(unread > 0, "target should have unread notifications");
        const markedAll = await markAllNotificationsRead(targetActor);
        assertEquals(markedAll, unread);
        assertEquals(
          await countNotifications(targetActor, { unread: true }),
          0,
        );

        await assertRejects(
          async () =>
            await dispatchCorrespondenceNotification(targetActor, {
              _id: idOf(row),
            }),
          Error,
          "You cant do this",
        );

        await dispatchNotification(idOf(row));
        const dispatched = await correspondenceNotification.findOne({
          filters: { _id: new ObjectId(idOf(row)) },
        });
        assertEquals(dispatched?.status, "sent");
      },
    );

    await t.step("adapter failures mark external rows failed", async () => {
      const originalSms = notificationAdapters.sms;
      notificationAdapters.sms = {
        send: () => Promise.reject(new Error("sms adapter unavailable")),
      };

      try {
        const created = await createCorrespondenceNotification({
          userIds: [idOf(targetDoc)],
          title: "Adapter failure",
          body: "Body",
          channel: "sms",
          dedupeKey: `adapter-failure-${RUN_ID}`,
        });
        assertEquals(created, 2);

        const rows = await correspondenceNotification.find({
          filters: {
            "user._id": new ObjectId(idOf(targetDoc)),
            title: "Adapter failure",
          },
        }).toArray();

        const inApp = rows.find((row) => row.channel === "in_app");
        const sms = rows.find((row) => row.channel === "sms");
        assert(inApp);
        assert(sms);
        assertEquals(inApp?.status, "sent");
        assertEquals(sms?.status, "failed");
        assert(String(sms?.error).includes("sms adapter unavailable"));
      } finally {
        notificationAdapters.sms = originalSms;
      }
    });

    await t.step(
      "Secret notifications exclude unit heads and non-participants",
      async () => {
        const secret = await createDraft("Secret notification", {
          confidentiality: "Secret",
        });

        const viaUnit = await createCorrespondenceNotification({
          unitIds: [unitHead],
          correspondenceId: idOf(secret),
          title: "Secret unit notification",
          body: "Body",
          dedupeKey: `secret-unit-${RUN_ID}`,
        });
        assertEquals(viaUnit, 0);

        const viaNonParticipant = await createCorrespondenceNotification({
          userIds: [idOf(headDoc)],
          correspondenceId: idOf(secret),
          title: "Secret head notification",
          body: "Body",
          dedupeKey: `secret-head-${RUN_ID}`,
        });
        assertEquals(viaNonParticipant, 0);

        const viaParticipant = await createCorrespondenceNotification({
          userIds: [idOf(authorDoc)],
          correspondenceId: idOf(secret),
          title: "Secret participant notification",
          body: "Body",
          dedupeKey: `secret-author-${RUN_ID}`,
        });
        assertEquals(viaParticipant, 1);
      },
    );

    await t.step(
      "cross-organization notification recipients are rejected",
      async () => {
        const draft = await createDraft("Cross org notification");

        const onlyOutsider = await createCorrespondenceNotification({
          userIds: [idOf(outsiderDoc)],
          correspondenceId: idOf(draft),
          title: "Cross org only",
          body: "Body",
          dedupeKey: `cross-org-only-${RUN_ID}`,
        });
        assertEquals(onlyOutsider, 0);

        const mixed = await createCorrespondenceNotification({
          userIds: [idOf(outsiderDoc), idOf(targetDoc)],
          correspondenceId: idOf(draft),
          title: "Cross org mixed",
          body: "Body",
          dedupeKey: `cross-org-mixed-${RUN_ID}`,
        });
        assertEquals(mixed, 1);

        const outsiderRows = await correspondenceNotification.find({
          filters: {
            "user._id": new ObjectId(idOf(outsiderDoc)),
            title: "Cross org mixed",
          },
        }).toArray();
        assertEquals(outsiderRows.length, 0);
      },
    );

    await t.step(
      "inaccessible embedded correspondence is sanitized on read",
      async () => {
        const draft = await createDraft("Sanitized correspondence");
        const inserted = await correspondenceNotification.insertOne({
          doc: {
            channel: "in_app",
            status: "sent",
            title: "Sensitive title",
            body: "Sensitive body",
            dedupeKey: `sanitize-${RUN_ID}:${idOf(outsiderDoc)}`,
            sentAt: new Date(),
          },
          relations: {
            user: {
              _ids: new ObjectId(idOf(outsiderDoc)),
              relatedRelations: { correspondenceNotifications: true },
            },
            correspondence: {
              _ids: new ObjectId(idOf(draft)),
              relatedRelations: { notifications: true },
            },
          },
        });
        assert(inserted?._id);

        const got = await getNotification(outsiderActor, {
          _id: idOf(inserted),
        });
        assert(got);
        assertEquals(got?.correspondence, undefined);
        assertEquals(got?.title, "Correspondence notification");
        assertEquals(got?.body, "This notification is no longer available.");

        const listed = await listNotifications(outsiderActor, { limit: 500 });
        const listedRow = listed.find((row) => idOf(row) === idOf(inserted));
        assert(listedRow);
        assertEquals(listedRow?.correspondence, undefined);
        assertEquals(listedRow?.title, "Correspondence notification");
      },
    );

    await t.step(
      "Secret correspondence never reaches external adapters",
      async () => {
        const secret = await createDraft("Secret external", {
          confidentiality: "Secret",
        });
        const originalEmail = notificationAdapters.email;
        let adapterCalls = 0;
        notificationAdapters.email = {
          send: () => {
            adapterCalls += 1;
            return Promise.resolve();
          },
        };

        try {
          const created = await createCorrespondenceNotification({
            userIds: [idOf(authorDoc)],
            correspondenceId: idOf(secret),
            title: "Secret email",
            body: "Body",
            channel: "email",
            dedupeKey: `secret-email-${RUN_ID}`,
          });
          assertEquals(created, 2);

          const rows = await correspondenceNotification.find({
            filters: {
              "user._id": new ObjectId(idOf(authorDoc)),
              title: "Secret email",
            },
          }).toArray();
          const inApp = rows.find((row) => row.channel === "in_app");
          const email = rows.find((row) => row.channel === "email");
          assertEquals(inApp?.status, "sent");
          assertEquals(email?.status, "failed");
          assert(email?.error);
          assertEquals(adapterCalls, 0);
        } finally {
          notificationAdapters.email = originalEmail;
        }
      },
    );

    await t.step(
      "scheduled rules run and count their notifications",
      async () => {
        const rule = await addRule(managerActor, {
          organizationId: organizationA,
          name: "Scheduled notify rule",
          trigger: "scheduled",
          conditions: [{
            field: "subject",
            operator: "contains",
            value: "Scheduler rule",
          }],
          actions: [{
            type: "notify",
            params: {
              userIds: [idOf(targetDoc)],
              title: "Scheduled rule notice",
              dedupeKey: `scheduler-rule-${RUN_ID}`,
            },
          }],
        });
        assert(rule?._id);

        const draft = await createDraft("Scheduler rule candidate");
        await registerCorrespondence(authorActor, { _id: idOf(draft) });

        const result = await runCorrespondenceAutomation({
          organizationId: organizationA,
          now: new Date("2026-06-03T00:00:00.000Z"),
          dueSoonDays: 3,
        });

        assert(result.scheduledRules >= 1);
        assert(result.notificationsCreated >= 1);

        const rows = await correspondenceNotification.find({
          filters: {
            "correspondence._id": new ObjectId(idOf(draft)),
            "user._id": new ObjectId(idOf(targetDoc)),
            title: "Scheduled rule notice",
          },
        }).toArray();
        assertEquals(rows.length, 1);
        assertEquals(
          String((rows[0].payload as Doc)?.ruleId),
          idOf(rule),
        );
        assertEquals(rows[0].status, "sent");
      },
    );

    await t.step(
      "inbox overdue and pending signature are intersections",
      async () => {
        const overdueDraft = await createDraft("Filter overdue");
        const signatureDraft = await createDraft("Filter signature");
        const unrelatedDraft = await createDraft("Filter unrelated");

        for (const doc of [overdueDraft, signatureDraft]) {
          await assignCorrespondence(authorActor, {
            _id: idOf(doc),
            assignedToId: idOf(filterDoc),
          });
          await registerCorrespondence(authorActor, { _id: idOf(doc) });
        }

        const overdueRouting = await addRouting(authorActor, {
          _id: idOf(overdueDraft),
          routing: {
            toUnitId: unitA,
            toUserId: idOf(filterDoc),
            action: "approve",
            dueDate: new Date("2026-01-01T00:00:00.000Z"),
            isBlocking: true,
          },
        });
        await correspondenceRouting.findOneAndUpdate({
          filter: { _id: new ObjectId(idOf(overdueRouting)) },
          update: { $set: { status: "overdue" } },
        });

        await addSignature(managerActor, {
          correspondenceId: idOf(signatureDraft),
          userId: idOf(filterDoc),
        });

        await correspondence.findOneAndUpdate({
          filter: { _id: new ObjectId(idOf(unrelatedDraft)) },
          update: { $set: { status: "PendingSignature" } },
        });

        const overdueInbox = await getCorrespondenceInbox(filterActor, {
          filter: "overdue",
          limit: 100,
        });
        assertEquals(
          overdueInbox.items.map((row) => idOf(row)),
          [idOf(overdueDraft)],
        );

        const signatureInbox = await getCorrespondenceInbox(filterActor, {
          filter: "pendingSignature",
          limit: 100,
        });
        assertEquals(
          signatureInbox.items.map((row) => idOf(row)),
          [idOf(signatureDraft)],
        );
      },
    );

    await t.step("overdue and due-soon automation is idempotent", async () => {
      const now = new Date("2026-06-01T00:00:00.000Z");
      const overdueDraft = await createDraft("Overdue task");
      const dueSoonDraft = await createDraft("Due soon task");
      await registerCorrespondence(authorActor, { _id: idOf(overdueDraft) });
      await registerCorrespondence(authorActor, { _id: idOf(dueSoonDraft) });

      const overdueRouting = await addRouting(authorActor, {
        _id: idOf(overdueDraft),
        routing: {
          toUnitId: unitA,
          toUserId: idOf(targetDoc),
          action: "approve",
          dueDate: new Date(now.getTime() - 86400 * 1000),
          isBlocking: true,
        },
      });
      const dueSoonRouting = await addRouting(authorActor, {
        _id: idOf(dueSoonDraft),
        routing: {
          toUnitId: unitA,
          toUserId: idOf(targetDoc),
          action: "approve",
          dueDate: new Date(now.getTime() + 86400 * 1000),
          isBlocking: true,
        },
      });

      const first = await runCorrespondenceAutomation({
        organizationId: organizationA,
        now,
        dueSoonDays: 3,
      });
      assertEquals(first.overdue >= 1, true);
      assertEquals(first.dueSoon >= 1, true);
      assert(first.notificationsCreated >= 2);

      const before = await correspondenceNotification.find({
        filters: {
          "correspondence._id": {
            $in: [
              new ObjectId(idOf(overdueDraft)),
              new ObjectId(idOf(dueSoonDraft)),
            ],
          },
        },
      }).toArray();

      const overdue = await correspondenceRouting.findOne({
        filters: { _id: new ObjectId(idOf(overdueRouting)) },
      });
      assertEquals(overdue?.status, "overdue");

      const second = await runCorrespondenceAutomation({
        organizationId: organizationA,
        now,
        dueSoonDays: 3,
      });
      assertEquals(second.overdue, 0);
      assertEquals(second.dueSoon, 0);
      assertEquals(second.notificationsCreated, 0);

      const after = await correspondenceNotification.find({
        filters: {
          "correspondence._id": {
            $in: [
              new ObjectId(idOf(overdueDraft)),
              new ObjectId(idOf(dueSoonDraft)),
            ],
          },
        },
      }).toArray();
      assertEquals(after.length, before.length);

      const overdueCount = await notifyOverdue(idOf(dueSoonRouting), now);
      assertEquals(overdueCount, 2);

      const stats = await getCorrespondenceStats(managerActor, {
        organizationId: organizationA,
      });
      assert(stats.overdue >= 1);
    });

    await t.step(
      "inbox, outbox, thread, timeline, and stats are scoped",
      async () => {
        const draft = await createDraft("View subject");
        await assignCorrespondence(authorActor, {
          _id: idOf(draft),
          assignedToId: idOf(targetDoc),
        });

        const inbox = await getCorrespondenceInbox(targetActor, {
          filter: "all",
          limit: 100,
        });
        assert(inbox.items.some((row) => String(row._id) === idOf(draft)));
        assert(inbox.total >= 1);

        await markCorrespondenceRead(targetActor, { _id: idOf(draft) });
        const unread = await getCorrespondenceInbox(targetActor, {
          filter: "unread",
          limit: 100,
        });
        assert(!unread.items.some((row) => String(row._id) === idOf(draft)));

        const drafts = await getCorrespondenceInbox(authorActor, {
          filter: "drafts",
          limit: 100,
        });
        assert(
          drafts.items.some((row) =>
            String(row._id) === idOf(draft) && row.status === "Draft"
          ),
        );

        const outbox = await getCorrespondenceOutbox(authorActor, {
          limit: 100,
        });
        assert(outbox.items.some((row) => String(row._id) === idOf(draft)));

        const threadKey = `view-thread-${RUN_ID}`;
        await updateCorrespondence(authorActor, {
          _id: idOf(draft),
          threadKey,
        });

        const reply = await createCorrespondence(authorActor, {
          organizationId: organizationA,
          direction: "outgoing",
          subject: "View reply",
          content: "Reply",
          senderUnitId: unitA,
          ownerUnitId: unitA,
          replyToId: idOf(draft),
        });
        await updateCorrespondence(authorActor, {
          _id: idOf(reply),
          threadKey,
        });

        const secretReply = await createCorrespondence(managerActor, {
          organizationId: organizationA,
          direction: "outgoing",
          subject: "View secret reply",
          content: "Secret reply",
          confidentiality: "Secret",
          senderUnitId: unitA,
          ownerUnitId: unitA,
          replyToId: idOf(draft),
        });
        await updateCorrespondence(managerActor, {
          _id: idOf(secretReply),
          threadKey,
        });

        const foreign = await createCorrespondence(managerActor, {
          organizationId: organizationB,
          direction: "internal",
          subject: "Foreign thread row",
          content: "Foreign",
          senderUnitId: unitB,
          ownerUnitId: unitB,
        });
        await updateCorrespondence(managerActor, {
          _id: idOf(foreign),
          threadKey,
        });

        const thread = await getCorrespondenceThread(authorActor, {
          _id: idOf(draft),
          get: { _id: 1, subject: 1 },
        });
        assertEquals(
          thread.map((row) => String(row._id)),
          [idOf(draft), idOf(reply)],
        );
        assert(!thread.some((row) => String(row._id) === idOf(secretReply)));
        assert(!thread.some((row) => String(row._id) === idOf(foreign)));

        const byThreadKey = await getCorrespondenceThread(authorActor, {
          threadKey,
          get: { _id: 1, subject: 1 },
        });
        assertEquals(
          byThreadKey.map((row) => String(row._id)),
          [idOf(draft), idOf(reply)],
        );

        await linkEntity(managerActor, {
          _id: idOf(draft),
          entityType: "unit",
          entityId: unitB,
        });

        const timeline = await getCorrespondenceTimeline(authorActor, {
          _id: idOf(draft),
          get: { _id: 1, subject: 1 },
        });
        assertEquals(
          String((timeline.correspondence as Doc)?._id),
          idOf(draft),
        );
        assertEquals((timeline.history as Doc[]).length >= 1, true);
        assert(Array.isArray(timeline.routings));
        assert(Array.isArray(timeline.signatures));
        assertEquals((timeline.links as Doc[]).length, 1);
        assertEquals((timeline.links as Doc[])[0].snapshot, undefined);
        assert(Array.isArray(timeline.notifications));

        const stats = await getCorrespondenceStats(managerActor, {
          organizationId: organizationA,
        });
        assert(Number(stats.total) >= 1);
        assert(stats.byStatus && typeof stats.byStatus === "object");

        const unitHeadStats = await getCorrespondenceStats(unitHeadActor, {
          organizationId: organizationA,
        });
        assert(Number(unitHeadStats.total) >= 1);

        const scopedInbox = await getCorrespondenceInbox(outsiderActor, {
          limit: 100,
        });
        assertEquals(scopedInbox.total, 0);

        await assertRejects(
          async () =>
            await getCorrespondenceStats(targetActor, {
              organizationId: organizationA,
            }),
          Error,
          "You cant do this",
        );

        await assertRejects(
          async () =>
            await getCorrespondenceStats(unitHeadActor, {
              organizationId: organizationB,
            }),
          Error,
          "You cant do this",
        );

        await assertRejects(
          async () =>
            await runCorrespondenceAutomationForActor(targetActor, {
              organizationId: organizationA,
            }),
          Error,
          "You cant do this",
        );

        await assertRejects(
          async () =>
            await runCorrespondenceAutomationForActor(unitHeadActor, {
              organizationId: organizationA,
            }),
          Error,
          "You cant do this",
        );
      },
    );

    await t.step("notification lists default to the owner", async () => {
      const own = await listNotifications(targetActor, { limit: 100 });
      assert(own.length > 0);
      for (const row of own) {
        assertEquals(String((row.user as Doc)?._id), idOf(targetDoc));
      }

      const managerOwn = await listNotifications(managerActor, { limit: 100 });
      for (const row of managerOwn) {
        assertEquals(String((row.user as Doc)?._id), idOf(managerDoc));
      }

      const filtered = await listNotifications(managerActor, {
        userId: idOf(targetDoc),
        limit: 100,
      });
      for (const row of filtered) {
        assertEquals(String((row.user as Doc)?._id), idOf(targetDoc));
      }

      const total = await countNotifications(targetActor, {});
      assertEquals(total, own.length);

      await dispatchCorrespondenceNotification(managerActor, {
        _id: idOf(own[0]),
      });
    });
  } finally {
    await dropTestDatabase();
  }
});
