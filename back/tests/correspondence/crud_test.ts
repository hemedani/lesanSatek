/**
 * Integration tests for correspondence CRUD services against a real MongoDB.
 *
 * A throwaway database (lesanSatek_test_correspondence_crud_*) is used and
 * dropped afterwards. The services are exercised directly so the tests do not
 * depend on the Lesan HTTP/context layer.
 *
 * Run with: deno task test
 */
import { assert, assertEquals, assertRejects } from "@std/assert";
import { create, MongoClient, ObjectId } from "lesan";
import type { ActiveRole } from "../../utils/authzPolicy.ts";
import type { CorrespondenceUser } from "../../src/correspondence/service.ts";

const RUN_ID = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const DB_NAME = `lesanSatek_test_correspondence_crud_${RUN_ID}`;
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
  correspondenceCategory: Model;
  correspondenceTemplate: Model;
};

const {
  user,
  organization,
  unit,
  correspondence,
  correspondenceCategory,
  correspondenceTemplate,
} = mod;

const {
  createCorrespondence,
  listCorrespondences,
  countCorrespondences,
  updateCorrespondence,
  updateCorrespondenceRelations,
  getCorrespondenceById,
  removeCorrespondence,
} = await import("../../src/correspondence/service.ts");

const { createCorrespondenceIndexes } = await import("../../models/mod.ts");

const { updateRelationsValidator } = await import(
  "../../src/correspondence/updateRelations/updateRelations.val.ts"
);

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
      mobile: `0912${
        String(Math.floor(Math.random() * 1e7)).padStart(7, "0")
      }`,
      email: `correspondence_${options.label}_${RUN_ID}@example.com`,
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
      name: `Correspondence Org ${label}`,
      enName: `Correspondence Org ${label}`,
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
      name: `Correspondence Unit ${label}`,
      enName: `Correspondence Unit ${label}`,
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

const createCategory = async (
  organizationId: string,
  creatorId: string,
  label: string,
): Promise<string> => {
  const created = await correspondenceCategory.insertOne({
    doc: {
      name: `Correspondence Category ${label}`,
      enName: `Correspondence Category ${label}`,
    },
    relations: {
      organization: {
        _ids: new ObjectId(organizationId),
        relatedRelations: { correspondenceCategories: true },
      },
      createdBy: {
        _ids: new ObjectId(creatorId),
        relatedRelations: { createdCorrespondenceCategories: true },
      },
    },
    projection: { _id: 1 },
  });

  return idOf(created);
};

const createTemplate = async (
  organizationId: string,
  creatorId: string,
  label: string,
): Promise<string> => {
  const created = await correspondenceTemplate.insertOne({
    doc: {
      name: `Correspondence Template ${label}`,
      subjectTemplate: `Subject ${label}`,
      bodyTemplate: `Body ${label}`,
      direction: "incoming",
    },
    relations: {
      organization: {
        _ids: new ObjectId(organizationId),
        relatedRelations: { correspondenceTemplates: true },
      },
      createdBy: {
        _ids: new ObjectId(creatorId),
        relatedRelations: { createdCorrespondenceTemplates: true },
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

Deno.test("correspondence CRUD services (integration)", async (t) => {
  await createCorrespondenceIndexes();

  const managerRole: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "Manager",
  };
  const employeeRole: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "Employee",
  };
  const ordinaryRole: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "Ordinary",
  };

  const managerDoc = await createUser({ label: "manager", role: managerRole });
  const organizationA = await createOrganization(idOf(managerDoc), "A");
  const organizationB = await createOrganization(idOf(managerDoc), "B");
  const unitA = await createUnit(organizationA, "A");
  const unitB = await createUnit(organizationB, "B");

  const orgHeadARole: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "OrgHead",
    scopeType: "organization",
    scopeId: organizationA,
  };

  const authorDoc = await createUser({
    label: "author",
    role: employeeRole,
    features: ["canManageCorrespondence"],
    unitIds: [unitA],
    organizationIds: [organizationA],
  });
  const otherDoc = await createUser({
    label: "other",
    role: employeeRole,
    unitIds: [unitA],
    organizationIds: [organizationA],
  });
  const ordinaryDoc = await createUser({
    label: "ordinary",
    role: ordinaryRole,
    unitIds: [unitA],
    organizationIds: [organizationA],
  });
  const orgHeadADoc = await createUser({
    label: "orghead-a",
    role: orgHeadARole,
    unitIds: [unitA],
    organizationIds: [organizationA],
  });

  const managerActor = actor(managerDoc, managerRole);
  const authorActor = actor(authorDoc, employeeRole, [unitA], [organizationA]);
  const otherActor = actor(otherDoc, employeeRole, [unitA], [organizationA]);
  const ordinaryActor = actor(
    ordinaryDoc,
    ordinaryRole,
    [unitA],
    [organizationA],
  );
  const orgHeadAActor = actor(
    orgHeadADoc,
    orgHeadARole,
    [unitA],
    [organizationA],
  );

  try {
    let draftId = "";

    await t.step(
      "an Employee with canManageCorrespondence creates a Draft",
      async () => {
        const created = await createCorrespondence(authorActor, {
          organizationId: organizationA,
          direction: "incoming",
          subject: "Draft subject",
          content: "Draft content",
          senderUnitId: unitA,
          ownerUnitId: unitA,
          recipients: [{ kind: "to", unitId: unitA }],
        });

        assert(created);
        draftId = idOf(created);
        assertEquals(created.status, "Draft");
        assert(Array.isArray(created.history));
        const history = created.history as Doc[];
        assertEquals(history.length, 1);
        assertEquals(history[0].action, "created");
        const performed = history[0].performed as Doc;
        assertEquals(performed.by, String(authorDoc._id));
        assertEquals(performed.name, "Correspondence author");
        assertEquals((performed.role as Doc).name, "Employee");
      },
    );

    await t.step("an Ordinary user cannot create correspondence", async () => {
      await assertRejects(
        async () =>
          await createCorrespondence(ordinaryActor, {
            organizationId: organizationA,
            direction: "incoming",
            subject: "Ordinary subject",
            senderUnitId: unitA,
          }),
        Error,
        "You cant do this",
      );
    });

    await t.step(
      "registerNow assigns a Registered status and a formatted number",
      async () => {
        const created = await createCorrespondence(authorActor, {
          organizationId: organizationA,
          direction: "incoming",
          subject: "Registered subject",
          senderUnitId: unitA,
          ownerUnitId: unitA,
          registerNow: true,
        });

        assert(created);
        assertEquals(created.status, "Registered");
        assert(
          /^IN-\d{4}-\d{6}$/.test(String(created.number)),
          `unexpected number ${created.number}`,
        );

        const history = created.history as Doc[];
        assertEquals(history.map((entry) => entry.action), [
          "created",
          "registered",
        ]);
      },
    );

    await t.step("gets is scoped to the active role organization", async () => {
      await createCorrespondence(authorActor, {
        organizationId: organizationA,
        direction: "incoming",
        subject: "OrgScope A",
        senderUnitId: unitA,
        ownerUnitId: unitA,
      });
      await createCorrespondence(managerActor, {
        organizationId: organizationB,
        direction: "incoming",
        subject: "OrgScope B",
        senderUnitId: unitB,
        ownerUnitId: unitB,
      });

      const scoped = await listCorrespondences(orgHeadAActor, {
        search: "OrgScope",
        limit: 100,
      });

      assertEquals(scoped.length, 1);
      assertEquals(scoped[0].subject, "OrgScope A");

      const all = await listCorrespondences(managerActor, {
        search: "OrgScope",
        limit: 100,
      });
      assertEquals(all.length, 2);
    });

    await t.step("update rejects a non-author Employee", async () => {
      await assertRejects(
        async () =>
          await updateCorrespondence(otherActor, {
            _id: draftId,
            subject: "Hijacked",
          }),
        Error,
        "You cant do this",
      );
    });

    await t.step("update accepts the author", async () => {
      const updated = await updateCorrespondence(authorActor, {
        _id: draftId,
        subject: "Updated subject",
        priority: "High",
      });

      assert(updated);
      assertEquals(updated.subject, "Updated subject");
      assertEquals(updated.priority, "High");

      const history = updated.history as Doc[];
      assertEquals(history.map((entry) => entry.action), [
        "created",
        "updated",
      ]);
    });

    await t.step("update rejects Archived and Cancelled documents", async () => {
      for (const status of ["Archived", "Cancelled"] as const) {
        const created = await createCorrespondence(authorActor, {
          organizationId: organizationA,
          direction: "incoming",
          subject: `Read only ${status}`,
          senderUnitId: unitA,
          ownerUnitId: unitA,
        });

        await correspondence.findOneAndUpdate({
          filter: { _id: new ObjectId(idOf(created)) },
          update: { $set: { status } },
        });

        await assertRejects(
          async () =>
            await updateCorrespondence(authorActor, {
              _id: idOf(created),
              subject: "Should fail",
            }),
          Error,
        );
      }
    });

    await t.step("remove rejects non-Draft and accepts Draft", async () => {
      const registered = await createCorrespondence(authorActor, {
        organizationId: organizationA,
        direction: "incoming",
        subject: "Cannot remove registered",
        senderUnitId: unitA,
        ownerUnitId: unitA,
        registerNow: true,
      });

      await assertRejects(
        async () =>
          await removeCorrespondence(authorActor, { _id: idOf(registered) }),
        Error,
      );

      const draft = await createCorrespondence(authorActor, {
        organizationId: organizationA,
        direction: "internal",
        subject: "Removable draft",
        senderUnitId: unitA,
        ownerUnitId: unitA,
      });

      await removeCorrespondence(authorActor, { _id: idOf(draft) });

      await assertRejects(
        async () => await getCorrespondenceById(authorActor, idOf(draft)),
        Error,
      );
    });

    await t.step("count matches the gets filters", async () => {
      for (const subject of ["Count one", "Count two"]) {
        await createCorrespondence(authorActor, {
          organizationId: organizationA,
          direction: "incoming",
          subject,
          senderUnitId: unitA,
          ownerUnitId: unitA,
        });
      }
      await createCorrespondence(managerActor, {
        organizationId: organizationB,
        direction: "incoming",
        subject: "Count foreign",
        senderUnitId: unitB,
        ownerUnitId: unitB,
      });

      const filter = { search: "Count", status: "Draft", limit: 100 };
      const list = await listCorrespondences(orgHeadAActor, filter);
      const total = await countCorrespondences(orgHeadAActor, filter);

      assertEquals(list.length, 2);
      assertEquals(total, list.length);
    });

    await t.step(
      "rejects relation targets from another organization on create",
      async () => {
        const foreignDoc = await createUser({
          label: "foreign-assignee",
          role: employeeRole,
          unitIds: [unitB],
          organizationIds: [organizationB],
        });
        const foreignCategory = await createCategory(
          organizationB,
          idOf(managerDoc),
          "B",
        );
        const foreignTemplate = await createTemplate(
          organizationB,
          idOf(managerDoc),
          "B",
        );
        const foreignReply = await createCorrespondence(managerActor, {
          organizationId: organizationB,
          direction: "outgoing",
          subject: "Foreign reply target",
          senderUnitId: unitB,
          ownerUnitId: unitB,
        });

        await assertRejects(
          async () =>
            await createCorrespondence(authorActor, {
              organizationId: organizationA,
              direction: "incoming",
              subject: "Foreign assignee",
              senderUnitId: unitA,
              ownerUnitId: unitA,
              assignedToId: idOf(foreignDoc),
            }),
          Error,
          "You cant do this",
        );

        await assertRejects(
          async () =>
            await createCorrespondence(authorActor, {
              organizationId: organizationA,
              direction: "incoming",
              subject: "Foreign category",
              senderUnitId: unitA,
              ownerUnitId: unitA,
              categoryId: foreignCategory,
            }),
          Error,
          "You cant do this",
        );

        await assertRejects(
          async () =>
            await createCorrespondence(authorActor, {
              organizationId: organizationA,
              direction: "incoming",
              subject: "Foreign template",
              senderUnitId: unitA,
              ownerUnitId: unitA,
              templateId: foreignTemplate,
            }),
          Error,
          "You cant do this",
        );

        await assertRejects(
          async () =>
            await createCorrespondence(authorActor, {
              organizationId: organizationA,
              direction: "incoming",
              subject: "Foreign reply",
              senderUnitId: unitA,
              ownerUnitId: unitA,
              replyToId: idOf(foreignReply),
            }),
          Error,
          "You cant do this",
        );
      },
    );

    let relationDraftId = "";

    await t.step(
      "accepts same-organization relation targets on create",
      async () => {
        const category = await createCategory(
          organizationA,
          idOf(managerDoc),
          "A",
        );
        const template = await createTemplate(
          organizationA,
          idOf(managerDoc),
          "A",
        );
        const replyTarget = await createCorrespondence(authorActor, {
          organizationId: organizationA,
          direction: "outgoing",
          subject: "Reply target within org",
          senderUnitId: unitA,
          ownerUnitId: unitA,
        });

        const created = await createCorrespondence(authorActor, {
          organizationId: organizationA,
          direction: "incoming",
          subject: "Same-org relations",
          senderUnitId: unitA,
          ownerUnitId: unitA,
          assignedToId: idOf(otherDoc),
          categoryId: category,
          templateId: template,
          replyToId: idOf(replyTarget),
        });

        assert(created);
        assertEquals(idOf(created.assignedTo as Doc), idOf(otherDoc));
        assertEquals(idOf(created.category as Doc), category);
        assertEquals(idOf(created.template as Doc), template);
        assertEquals(idOf(created.replyTo as Doc), idOf(replyTarget));
        relationDraftId = idOf(created);
      },
    );

    await t.step(
      "rejects foreign relation targets on updateRelations",
      async () => {
        const foreignCategory = await createCategory(
          organizationB,
          idOf(managerDoc),
          "B-update",
        );
        const foreignTemplate = await createTemplate(
          organizationB,
          idOf(managerDoc),
          "B-update",
        );
        const foreignReply = await createCorrespondence(managerActor, {
          organizationId: organizationB,
          direction: "outgoing",
          subject: "Foreign reply target update",
          senderUnitId: unitB,
          ownerUnitId: unitB,
        });

        await assertRejects(
          async () =>
            await updateCorrespondenceRelations(authorActor, {
              _id: relationDraftId,
              categoryId: foreignCategory,
            }),
          Error,
          "You cant do this",
        );

        await assertRejects(
          async () =>
            await updateCorrespondenceRelations(authorActor, {
              _id: relationDraftId,
              templateId: foreignTemplate,
            }),
          Error,
          "You cant do this",
        );

        await assertRejects(
          async () =>
            await updateCorrespondenceRelations(authorActor, {
              _id: relationDraftId,
              replyToId: idOf(foreignReply),
            }),
          Error,
          "You cant do this",
        );
      },
    );

    await t.step(
      "updateRelations validator accepts null category and template",
      () => {
        const parsed = create({
          set: {
            activeRoleId: crypto.randomUUID(),
            _id: String(new ObjectId()),
            categoryId: null,
            templateId: null,
            replyToId: null,
          },
          get: {},
        }, updateRelationsValidator());

        assertEquals(parsed.set.categoryId, null);
        assertEquals(parsed.set.templateId, null);
        assertEquals(parsed.set.replyToId, null);
      },
    );

    await t.step(
      "clearing category and template via updateRelations works",
      async () => {
        const cleared = await updateCorrespondenceRelations(authorActor, {
          _id: relationDraftId,
          categoryId: null,
          templateId: null,
        });

        assert(cleared);
        assertEquals(cleared.category, undefined);
        assertEquals(cleared.template, undefined);

        const reloaded = await getCorrespondenceById(
          authorActor,
          relationDraftId,
        );
        assertEquals(reloaded.category, undefined);
        assertEquals(reloaded.template, undefined);
      },
    );

    await t.step(
      "manual numbers are unique per organization and never crash",
      async () => {
        const first = await createCorrespondence(authorActor, {
          organizationId: organizationA,
          direction: "incoming",
          subject: "Manual number one",
          senderUnitId: unitA,
          ownerUnitId: unitA,
          registerNow: true,
          number: "MANUAL-DUP-1",
        });

        assert(first);
        assertEquals(first.number, "MANUAL-DUP-1");

        await assertRejects(
          async () =>
            await createCorrespondence(authorActor, {
              organizationId: organizationA,
              direction: "incoming",
              subject: "Manual number duplicate",
              senderUnitId: unitA,
              ownerUnitId: unitA,
              registerNow: true,
              number: "MANUAL-DUP-1",
            }),
          Error,
        );

        const otherOrg = await createCorrespondence(managerActor, {
          organizationId: organizationB,
          direction: "incoming",
          subject: "Manual number other org",
          senderUnitId: unitB,
          ownerUnitId: unitB,
          registerNow: true,
          number: "MANUAL-DUP-1",
        });

        assert(otherOrg);
        assertEquals(otherOrg.number, "MANUAL-DUP-1");
      },
    );
  } finally {
    await dropTestDatabase();
  }
});
