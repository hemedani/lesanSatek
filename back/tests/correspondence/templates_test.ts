/**
 * Integration tests for correspondence templates, categories, and signatures.
 *
 * A throwaway database is used and dropped afterwards. Services are exercised
 * directly so the tests do not depend on the Lesan HTTP/context layer.
 *
 * Run with: deno task test
 */
import { assert, assertEquals, assertRejects } from "@std/assert";
import { MongoClient, ObjectId } from "lesan";
import type { ActiveRole } from "../../utils/authzPolicy.ts";
import type { CorrespondenceUser } from "../../src/correspondence/service.ts";

const RUN_ID = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const DB_NAME = `lesanSatek_test_correspondence_templates_${RUN_ID}`;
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
};

const { user, organization, unit, correspondence } = mod;

const {
  addCategory,
  addSignature,
  addTemplate,
  activateTemplate,
  countCategories,
  countSignatures,
  countTemplates,
  createCorrespondence,
  duplicateTemplate,
  getCategory,
  getSignature,
  getTemplate,
  listCategories,
  listSignatures,
  listTemplates,
  registerCorrespondence,
  rejectSignature,
  removeCategory,
  removeTemplate,
  renderTemplatePreview,
  signCorrespondence,
  updateCategoryRelations,
  updateTemplateRelations,
} = await import("../../src/correspondence/service.ts");

const { createCorrespondenceIndexes } = await import("../../models/mod.ts");

const idOf = (doc: Doc | null | undefined): string => String(doc?._id);

const idOfRelation = (doc: Doc | null | undefined, key: string): string =>
  String((doc?.[key] as Doc | null | undefined)?._id);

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
      email: `correspondence_templates_${options.label}_${RUN_ID}@example.com`,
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
      name: `Templates Org ${label}`,
      enName: `Templates Org ${label}`,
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
      name: `Templates Unit ${label}`,
      enName: `Templates Unit ${label}`,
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

const sha256Hex = async (input: string): Promise<string> => {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(input),
  );

  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
};

const dropTestDatabase = async (): Promise<void> => {
  const client = new MongoClient(MONGO_URI);
  await client.connect();
  await client.db(DB_NAME).dropDatabase();
  await client.close();
};

Deno.test("correspondence templates, categories, signatures (integration)", async (t) => {
  await createCorrespondenceIndexes();

  const managerRole: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "Manager",
  };
  const employeeRole: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "Employee",
  };
  const orgHeadNoFeatureRole: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "OrgHead",
    scopeType: "organization",
    scopeId: "",
  };
  const orgHeadFeatureRole: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "OrgHead",
    scopeType: "organization",
    scopeId: "",
  };

  const managerDoc = await createUser({ label: "manager", role: managerRole });
  const organizationA = await createOrganization(idOf(managerDoc), "A");
  const organizationB = await createOrganization(idOf(managerDoc), "B");
  const unitA = await createUnit(organizationA, "A");
  const unitA2 = await createUnit(organizationA, "A2");
  const unitB = await createUnit(organizationB, "B");

  orgHeadNoFeatureRole.scopeId = organizationA;
  orgHeadFeatureRole.scopeId = organizationA;

  const authorDoc = await createUser({
    label: "author",
    role: employeeRole,
    features: ["canManageCorrespondence"],
    unitIds: [unitA],
    organizationIds: [organizationA],
  });
  const secondDoc = await createUser({
    label: "second",
    role: employeeRole,
    unitIds: [unitA],
    organizationIds: [organizationA],
  });
  const outsiderDoc = await createUser({
    label: "outsider",
    role: employeeRole,
    unitIds: [unitB],
    organizationIds: [organizationB],
  });
  const plainEmployeeDoc = await createUser({
    label: "plain-employee",
    role: employeeRole,
    unitIds: [unitA],
    organizationIds: [organizationA],
  });
  const orgHeadNoFeatureDoc = await createUser({
    label: "org-head-no-feature",
    role: orgHeadNoFeatureRole,
    unitIds: [unitA],
    organizationIds: [organizationA],
  });
  const orgHeadFeatureDoc = await createUser({
    label: "org-head-feature",
    role: orgHeadFeatureRole,
    features: ["canManageCorrespondenceTemplates"],
    unitIds: [unitA],
    organizationIds: [organizationA],
  });

  const managerActor = actor(managerDoc, managerRole);
  const authorActor = actor(authorDoc, employeeRole, [unitA], [organizationA]);
  const secondActor = actor(secondDoc, employeeRole, [unitA], [organizationA]);
  const plainEmployeeActor = actor(
    plainEmployeeDoc,
    employeeRole,
    [unitA],
    [organizationA],
  );
  const outsiderActor = actor(outsiderDoc, employeeRole, [unitB], [organizationB]);
  const orgHeadNoFeatureActor = actor(
    orgHeadNoFeatureDoc,
    orgHeadNoFeatureRole,
    [unitA],
    [organizationA],
  );
  const orgHeadFeatureActor = actor(
    orgHeadFeatureDoc,
    orgHeadFeatureRole,
    [unitA],
    [organizationA],
  );

  const createRegistered = async (
    subject: string,
    content = "Signature content",
  ): Promise<string> => {
    const draft = await createCorrespondence(authorActor, {
      organizationId: organizationA,
      direction: "incoming",
      subject,
      content,
      senderUnitId: unitA,
      ownerUnitId: unitA,
    }) as Doc;

    await registerCorrespondence(managerActor, { _id: idOf(draft) });

    return idOf(draft);
  };

  try {
    await t.step(
      "renderTemplatePreview substitutes values, defaults, preserves unknown placeholders, and reports missing",
      async () => {
        const template = await addTemplate(managerActor, {
          organizationId: organizationA,
          name: "Notice",
          subjectTemplate: "Hello {{name}} {{ team }} {{unknown}}",
          bodyTemplate: "Note: {{ note }} for {{name}}",
          direction: "outgoing",
          variables: [
            { key: "name", label: "Name", required: true },
            { key: "team", label: "Team", required: true, defaultValue: "Ops" },
            { key: "note", label: "Note", required: false },
          ],
        }) as Doc;

        const preview = await renderTemplatePreview(managerActor, {
          _id: idOf(template),
          values: { name: "Ali" },
        });

        assertEquals(preview.subject, "Hello Ali Ops {{unknown}}");
        assertEquals(preview.body, "Note: {{ note }} for Ali");
        assertEquals(preview.missing, []);
        assertEquals([...preview.usedVariables].sort(), ["name", "team"]);

        const missing = await renderTemplatePreview(managerActor, {
          _id: idOf(template),
          values: {},
        });

        assertEquals(missing.missing, ["name"]);

        const stored = await getTemplate(managerActor, { _id: idOf(template) });
        assertEquals(stored?.subjectTemplate, template.subjectTemplate);
        assertEquals(stored?.bodyTemplate, template.bodyTemplate);
      },
    );

    await t.step(
      "duplicateTemplate copies fields into an inactive v1 and activate flips isActive",
      async () => {
        const template = await addTemplate(managerActor, {
          organizationId: organizationA,
          name: "Duplicate me",
          subjectTemplate: "Subject {{key}}",
          bodyTemplate: "Body {{key}}",
          direction: "internal",
        }) as Doc;

        const copy = await duplicateTemplate(managerActor, {
          _id: idOf(template),
        }) as Doc;

        assertEquals(copy.name, "Duplicate me (Copy)");
        assertEquals(copy.version, 1);
        assertEquals(copy.isActive, false);
        assertEquals(copy.subjectTemplate, template.subjectTemplate);
        assertEquals(copy.bodyTemplate, template.bodyTemplate);
        assertEquals(idOfRelation(copy, "organization"), organizationA);

        const activated = await activateTemplate(managerActor, {
          _id: idOf(copy),
        });
        assertEquals(activated?.isActive, true);

        const deactivated = await activateTemplate(managerActor, {
          _id: idOf(copy),
          active: false,
        });
        assertEquals(deactivated?.isActive, false);
      },
    );

    await t.step(
      "template and category mutations require organization managers with the feature",
      async () => {
        const input = {
          organizationId: organizationA,
          name: "Gated",
          subjectTemplate: "Subject",
          bodyTemplate: "Body",
          direction: "internal",
        } as const;

        await assertRejects(
          async () => await addTemplate(plainEmployeeActor, input),
          Error,
        );
        await assertRejects(
          async () => await addCategory(plainEmployeeActor, {
            organizationId: organizationA,
            name: "Gated category",
          }),
          Error,
        );
        await assertRejects(
          async () => await addTemplate(orgHeadNoFeatureActor, input),
          Error,
        );

        const allowed = await addTemplate(orgHeadFeatureActor, input);
        assert(allowed?._id);

        const category = await addCategory(orgHeadFeatureActor, {
          organizationId: organizationA,
          name: "Allowed category",
        });
        assert(category?._id);
      },
    );

    await t.step(
      "categories persist parent/default assignee and templates link categories in the same organization",
      async () => {
        const root = await addCategory(managerActor, {
          organizationId: organizationA,
          name: "Root",
          keywords: ["root"],
        }) as Doc;

        const category = await addCategory(managerActor, {
          organizationId: organizationA,
          name: "Finance",
          keywords: ["invoice", "budget"],
          parentCategoryId: idOf(root),
          defaultAssigneeUnitId: unitA,
        }) as Doc;

        assertEquals(idOfRelation(category, "parentCategory"), idOf(root));
        assertEquals(idOfRelation(category, "defaultAssigneeUnit"), unitA);

        const updated = await updateCategoryRelations(managerActor, {
          _id: idOf(category),
          parentCategoryId: null,
          defaultAssigneeUnitId: unitA2,
        }) as Doc;

        assert(!updated.parentCategory);
        assertEquals(idOfRelation(updated, "defaultAssigneeUnit"), unitA2);

        const template = await addTemplate(managerActor, {
          organizationId: organizationA,
          name: "Categorized",
          subjectTemplate: "Subject",
          bodyTemplate: "Body",
          direction: "incoming",
        }) as Doc;

        const linked = await updateTemplateRelations(managerActor, {
          _id: idOf(template),
          categoryId: idOf(category),
        }) as Doc;

        assertEquals(idOfRelation(linked, "category"), idOf(category));

        const fetched = await getTemplate(managerActor, { _id: idOf(template) });
        assertEquals(idOfRelation(fetched, "category"), idOf(category));

        const foreignCategory = await addCategory(managerActor, {
          organizationId: organizationB,
          name: "Foreign",
        }) as Doc;

        await assertRejects(
          async () =>
            await updateTemplateRelations(managerActor, {
              _id: idOf(template),
              categoryId: idOf(foreignCategory),
            }),
          Error,
        );

        await assertRejects(
          async () =>
            await addTemplate(managerActor, {
              organizationId: organizationA,
              name: "Foreign category link",
              subjectTemplate: "Subject",
              bodyTemplate: "Body",
              direction: "incoming",
              categoryId: idOf(foreignCategory),
            }),
          Error,
        );

        assertEquals(await countCategories(managerActor, {
          organizationId: organizationA,
        }) >= 3, true);
        assertEquals(await countTemplates(managerActor, {
          organizationId: organizationA,
        }) >= 2, true);

        const listed = await listTemplates(managerActor, {
          organizationId: organizationA,
          search: "Categorized",
        });
        assert(listed.some((row) => idOf(row) === idOf(template)));

        const listedCategories = await listCategories(managerActor, {
          organizationId: organizationA,
        });
        assert(listedCategories.some((row) => idOf(row) === idOf(category)));

        await assertRejects(
          async () => await getTemplate(outsiderActor, { _id: idOf(template) }),
          Error,
        );

        const readable = await getTemplate(plainEmployeeActor, {
          _id: idOf(template),
        });
        assertEquals(idOf(readable), idOf(template));

        await removeTemplate(managerActor, { _id: idOf(template) });
        await removeCategory(managerActor, { _id: idOf(category) });
      },
    );

    await t.step(
      "signature add assigns sequential order and moves Registered to PendingSignature",
      async () => {
        const correspondenceId = await createRegistered("Ordered signatures");

        const first = await addSignature(managerActor, {
          correspondenceId,
          userId: idOf(authorDoc),
        }) as Doc;
        assertEquals(first.order, 1);
        assertEquals(first.status, "pending");

        const second = await addSignature(managerActor, {
          correspondenceId,
          userId: idOf(secondDoc),
          role: "approver",
        }) as Doc;
        assertEquals(second.order, 2);

        const rows = await listSignatures(managerActor, { correspondenceId });
        assertEquals(rows.map((row) => row.order), [1, 2]);
        assertEquals(await countSignatures(managerActor, { correspondenceId }), 2);

        const fresh = await correspondence.findOne({
          filters: { _id: new ObjectId(correspondenceId) },
        });
        assertEquals(fresh?.status, "PendingSignature");

        const loaded = await getSignature(authorActor, { _id: idOf(first) });
        assertEquals(idOf(loaded), idOf(first));

        await assertRejects(
          async () => await getSignature(outsiderActor, { _id: idOf(first) }),
          Error,
        );
      },
    );

    await t.step(
      "sign stores a stable SHA-256 hash over correspondence content",
      async () => {
        const content = `Hash content ${RUN_ID}`;
        const correspondenceId = await createRegistered("Hash me", content);

        const signature = await addSignature(managerActor, {
          correspondenceId,
          userId: idOf(authorDoc),
        }) as Doc;

        const signed = await signCorrespondence(authorActor, {
          _id: idOf(signature),
          comment: "I sign",
        }) as Doc;

        assertEquals(signed.status, "signed");
        assert(signed.signedAt);
        assertEquals(signed.comment, "I sign");

        const signedAt = new Date(signed.signedAt as string | Date)
          .toISOString();
        const expected = await sha256Hex(
          `${correspondenceId}:${content}:${idOf(authorDoc)}:${signedAt}`,
        );
        assertEquals(signed.signatureHash, expected);

        assertEquals(
          signed.signatureHash,
          await sha256Hex(
            `${correspondenceId}:${content}:${idOf(authorDoc)}:${signedAt}`,
          ),
        );
      },
    );

    await t.step(
      "all signatures signed moves the correspondence to Approved",
      async () => {
        const correspondenceId = await createRegistered("Approval flow");

        const first = await addSignature(managerActor, {
          correspondenceId,
          userId: idOf(authorDoc),
        }) as Doc;
        const second = await addSignature(managerActor, {
          correspondenceId,
          userId: idOf(secondDoc),
        }) as Doc;

        await signCorrespondence(authorActor, { _id: idOf(first) });

        const pending = await correspondence.findOne({
          filters: { _id: new ObjectId(correspondenceId) },
        });
        assertEquals(pending?.status, "PendingSignature");

        await signCorrespondence(secondActor, { _id: idOf(second) });

        const approved = await correspondence.findOne({
          filters: { _id: new ObjectId(correspondenceId) },
        });
        assertEquals(approved?.status, "Approved");
        const history = approved?.history as Doc[];
        assertEquals(history[history.length - 1].action, "signed");
      },
    );

    await t.step(
      "any rejected signature moves the correspondence to Rejected",
      async () => {
        const correspondenceId = await createRegistered("Rejection flow");

        const first = await addSignature(managerActor, {
          correspondenceId,
          userId: idOf(authorDoc),
        }) as Doc;
        const second = await addSignature(managerActor, {
          correspondenceId,
          userId: idOf(secondDoc),
        }) as Doc;

        await signCorrespondence(authorActor, { _id: idOf(first) });

        const rejected = await rejectSignature(secondActor, {
          _id: idOf(second),
          comment: "Not acceptable",
        }) as Doc;
        assertEquals(rejected.status, "rejected");

        const fresh = await correspondence.findOne({
          filters: { _id: new ObjectId(correspondenceId) },
        });
        assertEquals(fresh?.status, "Rejected");
        const history = fresh?.history as Doc[];
        const last = history[history.length - 1];
        assertEquals(last.action, "signature_rejected");
        assertEquals((last.details as Doc).signatureId, idOf(second));
        assertEquals((last.details as Doc).comment, "Not acceptable");
      },
    );

    await t.step(
      "secret correspondence signatures are hidden from unit participants",
      async () => {
        const draft = await createCorrespondence(authorActor, {
          organizationId: organizationA,
          direction: "incoming",
          subject: "Secret signature",
          content: "Secret signature content",
          confidentiality: "Secret",
          senderUnitId: unitA,
          ownerUnitId: unitA,
        }) as Doc;
        const correspondenceId = idOf(draft);
        await registerCorrespondence(authorActor, { _id: correspondenceId });

        const signature = await addSignature(managerActor, {
          correspondenceId,
          userId: idOf(authorDoc),
        }) as Doc;

        await assertRejects(
          async () =>
            await getSignature(plainEmployeeActor, { _id: idOf(signature) }),
          Error,
        );
        assertEquals(
          await listSignatures(plainEmployeeActor, { correspondenceId }),
          [],
        );

        const asSigner = await getSignature(authorActor, {
          _id: idOf(signature),
        });
        assertEquals(idOf(asSigner), idOf(signature));
      },
    );

    await t.step(
      "only the designated user can sign or reject a signature",
      async () => {
        const correspondenceId = await createRegistered("Designated signer");

        const signature = await addSignature(managerActor, {
          correspondenceId,
          userId: idOf(secondDoc),
        }) as Doc;

        await assertRejects(
          async () =>
            await signCorrespondence(authorActor, { _id: idOf(signature) }),
          Error,
        );
        await assertRejects(
          async () =>
            await rejectSignature(authorActor, { _id: idOf(signature) }),
          Error,
        );

        await assertRejects(
          async () =>
            await addSignature(managerActor, {
              correspondenceId,
              userId: idOf(outsiderDoc),
            }),
          Error,
        );
      },
    );
  } finally {
    await dropTestDatabase();
  }
});
