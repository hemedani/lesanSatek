/**
 * Tests for the correspondence rule engine and rule management services.
 *
 * A throwaway database (lesanSatek_test_correspondence_rules_*) is used and
 * dropped afterwards. Services and utilities are exercised directly so the
 * tests do not depend on the Lesan HTTP/context layer.
 *
 * Run with: deno task test
 */
import { assert, assertEquals, assertRejects } from "@std/assert";
import { MongoClient, ObjectId } from "lesan";
import type { ActiveRole } from "../../utils/authzPolicy.ts";
import type { CorrespondenceUser } from "../../src/correspondence/service.ts";

const RUN_ID = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const DB_NAME = `lesanSatek_test_correspondence_rules_${RUN_ID}`;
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
  tag: Model;
  correspondence: Model;
  correspondenceCategory: Model;
  correspondenceRule: Model;
  correspondenceNotification: Model;
  correspondenceLink: Model;
  correspondenceRouting: Model;
  correspondenceSignature: Model;
};

const {
  user,
  organization,
  unit,
  tag,
  correspondence,
  correspondenceCategory,
  correspondenceRule,
  correspondenceNotification,
  correspondenceLink,
  correspondenceRouting,
  correspondenceSignature,
} = mod;

const {
  addRule,
  activateRule,
  countRules,
  createCorrespondence,
  getRule,
  listRules,
  removeRule,
  testRule,
  updateRule,
} = await import("../../src/correspondence/service.ts");

const { evaluateConditions, evaluateCorrespondenceRules } = await import(
  "../../utils/correspondenceRules.ts"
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
      mobile: `0914${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`,
      email: `correspondence_rules_${options.label}_${RUN_ID}@example.com`,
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
      name: `Rules Org ${label}`,
      enName: `Rules Org ${label}`,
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
      name: `Rules Unit ${label}`,
      enName: `Rules Unit ${label}`,
      type: "Administration",
      isActive: true,
    },
    relations,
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
      name: `Rules Category ${label}`,
      enName: `Rules Category ${label}`,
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

const createTag = async (label: string): Promise<string> => {
  const created = await tag.insertOne({
    doc: { name: `Rules Tag ${label}` },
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

Deno.test("evaluateConditions supports every operator and missing fields", () => {
  const context = {
    event: "purchasingRequest.submitted",
    organizationId: "org-1",
    correspondence: {
      direction: "incoming",
      type: "request",
      priority: "High",
      confidentiality: "Internal",
      subject: "Urgent request for lab kits",
      content: "Please deliver the requested kits",
      summary: "lab kits",
      keywords: ["kit", "urgent"],
      sender: { kind: "internal", userId: "u-1" },
      createdBy: { first_name: "Ali", last_name: "Rezaei" },
      senderUnit: { _id: "unit-1" },
      attachments: [{ _id: "f-1" }, { _id: "f-2" }],
      amount: 1200,
      createdAt: "2026-01-01T10:00:00.000Z",
    },
    links: [{ entityType: "purchasingRequest", entityId: "pr-1" }],
  };

  const check = (
    field: string,
    operator: string,
    value: string,
    valueType?: string,
  ): boolean =>
    evaluateConditions([{ field, operator, value, valueType }], context);

  assertEquals(check("direction", "equals", "incoming"), true);
  assertEquals(check("direction", "not_equals", "outgoing"), true);
  assertEquals(check("subject", "contains", "urgent"), true);
  assertEquals(check("subject", "starts_with", "Urgent"), true);
  assertEquals(check("subject", "ends_with", "kits"), true);
  assertEquals(check("type", "in", "letter,request,report"), true);
  assertEquals(check("attachmentCount", "gt", "1", "number"), true);
  assertEquals(check("attachmentCount", "lt", "3", "number"), true);
  assertEquals(check("amount", "gt", "1000", "number"), true);
  assertEquals(check("event", "exists", "yes"), true);
  assertEquals(check("subject", "regex", "lab\\s+kits"), true);
  assertEquals(check("keyword", "equals", "urgent"), true);
  assertEquals(check("keyword", "starts_with", "ur"), true);
  assertEquals(check("keyword", "starts_with", "it"), false);
  assertEquals(check("keyword", "ends_with", "ent"), true);
  assertEquals(check("keyword", "ends_with", "ur"), false);
  assertEquals(check("senderName", "equals", "Ali Rezaei"), true);
  assertEquals(check("relatedEntityType", "equals", "purchasingRequest"), true);
  assertEquals(check("relatedEntityId", "equals", "pr-1"), true);
  assertEquals(check("senderUnitId", "equals", "unit-1"), true);

  assertEquals(check("priority", "equals", "Low"), false);
  assertEquals(check("missing", "equals", "x"), false);
  assertEquals(check("missing", "not_equals", "x"), true);
  assertEquals(check("missing", "exists", "yes"), false);
  assertEquals(check("missing", "exists", ""), true);
  assertEquals(check("subject", "regex", "("), false);
  assertEquals(
    evaluateConditions([
      { field: "direction", operator: "equals", value: "incoming" },
      { field: "priority", operator: "equals", value: "High" },
    ], context),
    true,
  );
  assertEquals(
    evaluateConditions([
      { field: "direction", operator: "equals", value: "incoming" },
      { field: "priority", operator: "equals", value: "Low" },
    ], context),
    false,
  );
});

Deno.test("correspondence rule engine (integration)", async (t) => {
  await createCorrespondenceIndexes();

  const managerRole: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "Manager",
  };
  const orgHeadRole: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "OrgHead",
    scopeType: "organization",
    scopeId: "",
  };
  const employeeRole: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "Employee",
  };

  const managerDoc = await createUser({ label: "manager", role: managerRole });
  const organizationA = await createOrganization(idOf(managerDoc), "A");
  const organizationB = await createOrganization(idOf(managerDoc), "B");
  orgHeadRole.scopeId = organizationA;

  const headDoc = await createUser({
    label: "head",
    role: employeeRole,
    unitIds: [],
    organizationIds: [organizationA],
  });
  const assigneeDoc = await createUser({
    label: "assignee",
    role: employeeRole,
    organizationIds: [organizationA],
  });
  const authorDoc = await createUser({
    label: "author",
    role: employeeRole,
    features: ["canManageCorrespondence"],
    organizationIds: [organizationA],
  });
  const orgHeadDoc = await createUser({
    label: "orghead",
    role: orgHeadRole,
    features: ["canManageCorrespondenceRules"],
    organizationIds: [organizationA],
  });

  const unitA = await createUnit(organizationA, "A", idOf(headDoc));
  const unitA2 = await createUnit(organizationA, "A2", idOf(headDoc));
  const categoryA = await createCategory(organizationA, idOf(managerDoc), "A");
  const tagA = await createTag("A");

  const managerActor = actor(managerDoc, managerRole);
  const orgHeadActor = actor(orgHeadDoc, orgHeadRole, [], [organizationA]);
  const authorActor = actor(authorDoc, employeeRole, [unitA], [organizationA]);

  const createDraft = async (
    subject: string,
    overrides: Record<string, unknown> = {},
  ): Promise<Doc> =>
    await createCorrespondence(authorActor, {
      organizationId: organizationA,
      direction: "incoming",
      subject,
      content: "Rule engine content",
      senderUnitId: unitA,
      ownerUnitId: unitA,
      ...overrides,
    }) as Doc;

  const run = async (
    draft: Doc,
    trigger: string,
    extra: Record<string, unknown> = {},
  ) =>
    await evaluateCorrespondenceRules({
      organizationId: organizationA,
      trigger: trigger as never,
      context: {
        organizationId: organizationA,
        correspondence: draft,
        actorUnitId: unitA,
        actorUserId: idOf(authorDoc),
        ...extra,
      },
      actor: managerActor,
    });

  try {
    await t.step("priority ordering, filtering, and stopOnMatch", async () => {
      const lowRule = await addRule(managerActor, {
        organizationId: organizationA,
        name: "Low priority rule",
        trigger: "on_create",
        priority: 20,
        conditions: [{
          field: "subject",
          operator: "contains",
          value: "priority test",
        }],
        actions: [{
          type: "set_priority",
          params: { priority: "High" },
        }],
        stopOnMatch: false,
      });

      const highRule = await addRule(managerActor, {
        organizationId: organizationA,
        name: "High priority rule",
        trigger: "on_create",
        priority: 10,
        conditions: [{
          field: "subject",
          operator: "contains",
          value: "priority test",
        }],
        actions: [{
          type: "set_priority",
          params: { priority: "Urgent" },
        }],
        stopOnMatch: true,
      });

      const inactiveRule = await addRule(managerActor, {
        organizationId: organizationA,
        name: "Inactive rule",
        trigger: "on_create",
        isActive: false,
        priority: 1,
        conditions: [],
        actions: [{
          type: "set_priority",
          params: { priority: "Low" },
        }],
      });

      const otherOrgRule = await addRule(managerActor, {
        organizationId: organizationB,
        name: "Other org rule",
        trigger: "on_create",
        priority: 1,
        conditions: [],
        actions: [{
          type: "set_priority",
          params: { priority: "Low" },
        }],
      });

      const draft = await createDraft("priority test");
      const result = await run(draft, "on_create");

      assertEquals(result.errors, []);
      assert(
        result.matchedRuleIds.includes(idOf(highRule)),
        "highest priority rule should match",
      );
      assert(
        !result.matchedRuleIds.includes(idOf(inactiveRule)),
        "inactive rule must not match",
      );
      assert(
        !result.matchedRuleIds.includes(idOf(otherOrgRule)),
        "other organization rule must not match",
      );
      assert(
        !result.matchedRuleIds.includes(idOf(lowRule)),
        "stopOnMatch must stop after the first fully applied rule",
      );

      const reloaded = await correspondence.findOne({
        filters: { _id: new ObjectId(idOf(draft)) },
      });
      assertEquals(reloaded?.priority, "Urgent");

      const draft2 = await createDraft("priority test two");
      await updateRule(managerActor, {
        _id: idOf(highRule),
        fields: { stopOnMatch: true },
      });
      await activateRule(managerActor, { _id: idOf(lowRule), active: false });
      await updateRule(managerActor, {
        _id: idOf(highRule),
        fields: {
          stopOnMatch: false,
          actions: [{
            type: "set_priority",
            params: { priority: "Urgent" },
          }],
        },
      });

      const result2 = await run(draft2, "on_create");
      assert(result2.matchedRuleIds.includes(idOf(highRule)));
      assert(
        !result2.matchedRuleIds.includes(idOf(lowRule)),
        "inactive rule stays filtered",
      );
    });

    await t.step(
      "lower-priority rules still match when not stopped",
      async () => {
        const highRule = await addRule(managerActor, {
          organizationId: organizationA,
          name: "Lower priority high",
          trigger: "on_create",
          priority: 5,
          conditions: [{
            field: "subject",
            operator: "contains",
            value: "lower priority match",
          }],
          actions: [{
            type: "set_priority",
            params: { priority: "High" },
          }],
          stopOnMatch: false,
        });
        const lowRule = await addRule(managerActor, {
          organizationId: organizationA,
          name: "Lower priority low",
          trigger: "on_create",
          priority: 50,
          conditions: [{
            field: "subject",
            operator: "contains",
            value: "lower priority match",
          }],
          actions: [{
            type: "set_priority",
            params: { priority: "Low" },
          }],
          stopOnMatch: false,
        });

        const draft = await createDraft("lower priority match");
        const result = await run(draft, "on_create");

        assertEquals(result.errors, []);
        assert(result.matchedRuleIds.includes(idOf(highRule)));
        assert(result.matchedRuleIds.includes(idOf(lowRule)));

        const reloaded = await correspondence.findOne({
          filters: { _id: new ObjectId(idOf(draft)) },
        });
        assertEquals(reloaded?.priority, "Low");
      },
    );

    await t.step("failed action does not stop later rules", async () => {
      const failingRule = await addRule(managerActor, {
        organizationId: organizationA,
        name: "Failing assign rule",
        trigger: "on_refer",
        priority: 1,
        conditions: [],
        actions: [{
          type: "assign_unit",
          params: { unitId: "not-an-object-id" },
        }],
        stopOnMatch: true,
      });

      const laterRule = await addRule(managerActor, {
        organizationId: organizationA,
        name: "Later rule",
        trigger: "on_refer",
        priority: 2,
        conditions: [],
        actions: [{
          type: "set_priority",
          params: { priority: "High" },
        }],
        stopOnMatch: true,
      });

      const draft = await createDraft("failed action");
      const result = await run(draft, "on_refer");

      assert(result.errors.length > 0, "invalid unit must be reported");
      assert(result.matchedRuleIds.includes(idOf(failingRule)));
      assert(
        result.matchedRuleIds.includes(idOf(laterRule)),
        "a failed action must not stop later rules",
      );
      const reloaded = await correspondence.findOne({
        filters: { _id: new ObjectId(idOf(draft)) },
      });
      assertEquals(reloaded?.priority, "High");
    });

    await t.step("add_tag rejects unknown tags", async () => {
      const rule = await addRule(managerActor, {
        organizationId: organizationA,
        name: "Invalid tag rule",
        trigger: "on_status_change",
        conditions: [{
          field: "subject",
          operator: "contains",
          value: "invalid tag",
        }],
        actions: [{
          type: "add_tag",
          params: { tagId: new ObjectId().toString() },
        }],
      });

      const draft = await createDraft("invalid tag subject");
      const result = await run(draft, "on_status_change");

      assert(result.errors.length > 0);
      assert(result.matchedRuleIds.includes(idOf(rule)));

      const reloaded = await correspondence.findOne({
        filters: { _id: new ObjectId(idOf(draft)) },
        projection: { tags: { _id: 1 } },
      });
      assertEquals(((reloaded?.tags as Doc[]) ?? []).length, 0);
    });

    await t.step(
      "Secret rule notifications only reach participants",
      async () => {
        const rule = await addRule(managerActor, {
          organizationId: organizationA,
          name: "Secret notify rule",
          trigger: "on_status_change",
          conditions: [{
            field: "subject",
            operator: "contains",
            value: "secret notify",
          }],
          actions: [{
            type: "notify",
            params: {
              userIds: [idOf(assigneeDoc), idOf(authorDoc)],
              title: "Secret rule notice",
            },
          }],
        });

        const draft = await createDraft("secret notify subject", {
          confidentiality: "Secret",
        });
        const result = await run(draft, "on_status_change");

        assertEquals(result.errors, []);
        assert(result.matchedRuleIds.includes(idOf(rule)));

        const notifications = await correspondenceNotification.find({
          filters: {
            "correspondence._id": new ObjectId(idOf(draft)),
            title: "Secret rule notice",
          },
        }).toArray();
        assertEquals(notifications.length, 1);
        assertEquals(
          String((notifications[0].user as Doc)?._id),
          idOf(authorDoc),
        );
      },
    );

    await t.step(
      "applies assignment, category, tags, links, and notifications",
      async () => {
        const rule = await addRule(managerActor, {
          organizationId: organizationA,
          name: "Full action rule",
          trigger: "on_status_change",
          conditions: [{
            field: "subject",
            operator: "contains",
            value: "actions",
          }],
          actions: [
            { type: "assign_unit", params: { unitId: unitA2 } },
            { type: "assign_user", params: { userId: idOf(assigneeDoc) } },
            { type: "set_category", params: { categoryId: categoryA } },
            { type: "add_tag", params: { tagIds: [tagA] } },
            {
              type: "link_entity",
              params: {
                entityType: "unit",
                entityId: unitA2,
                relation: "reference",
              },
            },
            {
              type: "notify",
              params: {
                userIds: [idOf(assigneeDoc)],
                title: "Rule notification",
                body: "Rule body",
              },
            },
          ],
        });

        const draft = await createDraft("actions subject");
        const result = await run(draft, "on_status_change");

        assertEquals(result.errors, []);
        assert(result.matchedRuleIds.includes(idOf(rule)));
        assert(
          result.appliedActions.filter((action) => action === "notify")
            .length >= 1,
          "notify should be reported as applied",
        );

        const reloaded = await correspondence.findOne({
          filters: { _id: new ObjectId(idOf(draft)) },
          projection: {
            ownerUnit: { _id: 1 },
            assignedTo: { _id: 1 },
            category: { _id: 1 },
            tags: { _id: 1 },
          },
        });
        assertEquals(String((reloaded?.ownerUnit as Doc)?._id), unitA2);
        assertEquals(
          String((reloaded?.assignedTo as Doc)?._id),
          idOf(assigneeDoc),
        );
        assertEquals(String((reloaded?.category as Doc)?._id), categoryA);
        assertEquals(
          ((reloaded?.tags as Doc[]) ?? []).map((row) => String(row._id)),
          [tagA],
        );

        const links = await correspondenceLink.find({
          filters: { "correspondence._id": new ObjectId(idOf(draft)) },
        }).toArray();
        assertEquals(links.length, 1);
        assertEquals(links[0].autoCreated, true);
        assertEquals(links[0].entityType, "unit");

        const notifications = await correspondenceNotification.find({
          filters: {
            "correspondence._id": new ObjectId(idOf(draft)),
            "user._id": new ObjectId(idOf(assigneeDoc)),
          },
        }).toArray();
        assert(notifications.length >= 1);
      },
    );

    await t.step(
      "creates approvals, signatures, auto replies, and archives",
      async () => {
        const approvalDueDate = new Date("2026-07-01T00:00:00.000Z");
        const rule = await addRule(managerActor, {
          organizationId: organizationA,
          name: "Flow action rule",
          trigger: "scheduled",
          conditions: [{
            field: "subject",
            operator: "contains",
            value: "flow",
          }],
          actions: [
            {
              type: "request_approval",
              params: {
                unitId: unitA2,
                userId: idOf(assigneeDoc),
                dueDate: approvalDueDate,
              },
            },
            {
              type: "request_signature",
              params: { userId: idOf(assigneeDoc), role: "approver" },
            },
            { type: "auto_reply" },
            { type: "archive" },
          ],
        });

        const draft = await createDraft("flow subject", { registerNow: true });
        await correspondenceRouting.insertOne({
          doc: {
            action: "cc",
            status: "done",
            sequence: 1,
            isBlocking: false,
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
        });

        const result = await run(draft, "scheduled");

        assertEquals(result.errors, []);
        assert(result.matchedRuleIds.includes(idOf(rule)));

        const routings = await correspondenceRouting.find({
          filters: { "correspondence._id": new ObjectId(idOf(draft)) },
          sort: { sequence: 1 },
        }).toArray();
        assertEquals(routings.length, 2);
        const approvalRouting = routings.find((row) =>
          row.action === "approve"
        );
        assert(approvalRouting);
        assertEquals(approvalRouting?.isBlocking, true);
        assertEquals(approvalRouting?.status, "pending");
        assertEquals(approvalRouting?.sequence, 2);
        assertEquals(
          new Date(String(approvalRouting?.dueDate)).toISOString(),
          approvalDueDate.toISOString(),
        );

        const signatures = await correspondenceSignature.find({
          filters: { "correspondence._id": new ObjectId(idOf(draft)) },
        }).toArray();
        assertEquals(signatures.length, 1);
        assertEquals(signatures[0].status, "pending");

        const replies = await correspondence.find({
          filters: { "replyTo._id": new ObjectId(idOf(draft)) },
        }).toArray();
        assertEquals(replies.length, 1);
        assertEquals(replies[0].status, "Draft");
        assertEquals(replies[0].direction, "outgoing");

        const reloaded = await correspondence.findOne({
          filters: { _id: new ObjectId(idOf(draft)) },
        });
        assertEquals(reloaded?.status, "Archived");
      },
    );

    await t.step("rule service guards and test action", async () => {
      const ruleDoc = await addRule(managerActor, {
        organizationId: organizationA,
        name: "Testable rule",
        trigger: "on_create",
        conditions: [{
          field: "priority",
          operator: "equals",
          value: "High",
        }],
        actions: [],
      });

      const matched = await testRule(managerActor, {
        _id: idOf(ruleDoc),
        context: {
          correspondence: { priority: "High", subject: "x" },
          organizationId: organizationA,
        },
      });
      assertEquals(matched.matched, true);

      const unmatched = await testRule(managerActor, {
        _id: idOf(ruleDoc),
        context: {
          correspondence: { priority: "Low", subject: "x" },
          organizationId: organizationA,
        },
      });
      assertEquals(unmatched.matched, false);

      const stored = await getRule(managerActor, { _id: idOf(ruleDoc) });
      assertEquals(stored?.priority, 100);

      const projected = await testRule(managerActor, {
        _id: idOf(ruleDoc),
        context: {
          correspondence: { priority: "High" },
          organizationId: organizationA,
        },
        get: { matched: 1 },
      });
      assertEquals(projected.matched, true);
      assertEquals("ruleId" in projected, false);

      await updateRule(managerActor, {
        _id: idOf(ruleDoc),
        fields: { categoryId: categoryA },
      });
      const categorized = await getRule(managerActor, { _id: idOf(ruleDoc) });
      assertEquals(
        String((categorized?.category as Doc)?._id),
        categoryA,
      );

      const list = await listRules(orgHeadActor, {
        organizationId: organizationA,
        search: "Testable",
      });
      assertEquals(list.length, 1);
      assertEquals(
        await countRules(orgHeadActor, {
          organizationId: organizationA,
        }),
        12,
      );

      await assertRejects(
        async () =>
          await addRule(authorActor, {
            organizationId: organizationA,
            name: "Forbidden rule",
            trigger: "on_create",
            conditions: [],
            actions: [],
          }),
        Error,
        "You cant do this",
      );

      await assertRejects(
        async () =>
          await addRule(orgHeadActor, {
            organizationId: organizationB,
            name: "Cross org rule",
            trigger: "on_create",
            conditions: [],
            actions: [],
          }),
        Error,
        "You cant do this",
      );

      await removeRule(managerActor, { _id: idOf(ruleDoc) });
      const afterRemove = await correspondenceRule.find({
        filters: { _id: new ObjectId(idOf(ruleDoc)) },
      }).toArray();
      assertEquals(afterRemove.length, 0);
    });
  } finally {
    await dropTestDatabase();
  }
});
