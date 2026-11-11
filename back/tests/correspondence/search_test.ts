/**
 * Tests for correspondence search, filtering, confidentiality, and pagination.
 *
 * A throwaway database (lesanSatek_test_correspondence_search_*) is used and
 * dropped afterwards. Services are exercised directly so the tests do not
 * depend on the Lesan HTTP/context layer.
 *
 * Run with: deno task test
 */
import { assert, assertEquals } from "@std/assert";
import { MongoClient, ObjectId } from "lesan";
import type { ActiveRole } from "../../utils/authzPolicy.ts";
import type { CorrespondenceUser } from "../../src/correspondence/service.ts";

const RUN_ID = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const DB_NAME = `lesanSatek_test_correspondence_search_${RUN_ID}`;
const MONGO_URI = Deno.env.get("MONGO_URI") || "mongodb://127.0.0.1:27017/";

Deno.env.set("MONGO_DB", DB_NAME);
Deno.env.set("APP_PORT", "0");
Deno.env.set("ENV", "test");

type Doc = Record<string, unknown>;
type Model = {
  insertOne: (args: unknown) => Promise<Doc | null>;
  findOne: (args: unknown) => Promise<Doc | null>;
  find: (args: unknown) => { toArray: () => Promise<Doc[]> };
};

const mod = await import("../../mod.ts") as unknown as {
  user: Model;
  organization: Model;
  unit: Model;
  correspondence: Model;
};

const { user, organization, unit, correspondence } = mod;

const {
  countCorrespondences,
  getCorrespondenceInbox,
  getCorrespondenceOutbox,
  listCorrespondences,
} = await import("../../src/correspondence/service.ts");

const idOf = (doc: Doc | null | undefined): string => String(doc?._id);

const createUser = async (options: {
  label: string;
  role: ActiveRole;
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
      first_name: "Search",
      last_name: options.label,
      gender: "Male",
      mobile: `0913${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`,
      email: `search_${options.label}_${RUN_ID}@example.com`,
      password: "not-used",
      isGhost: false,
      features: [],
      roles: [options.role],
    },
    relations,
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
      name: `Search Org ${label}`,
      enName: `Search Org ${label}`,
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
  parentUnitId?: string,
  headId?: string,
): Promise<string> => {
  const relations: Record<string, unknown> = {
    organization: {
      _ids: new ObjectId(organizationId),
      relatedRelations: { units: true },
    },
  };

  if (parentUnitId) {
    relations.parentUnit = {
      _ids: new ObjectId(parentUnitId),
      relatedRelations: { subUnits: true },
    };
  }

  if (headId) {
    relations.head = {
      _ids: new ObjectId(headId),
      relatedRelations: { headedUnits: true },
    };
  }

  const created = await unit.insertOne({
    doc: {
      name: `Search Unit ${label}`,
      enName: `Search Unit ${label}`,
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
    features: [],
    units: unitIds.map((id) => ({ _id: id })),
    organizations: organizationIds.map((id) => ({ _id: id })),
  },
});

type InsertInput = {
  organizationId: string;
  createdById: string;
  subject: string;
  summary?: string;
  content?: string;
  status?: string;
  type?: string;
  priority?: string;
  confidentiality?: string | null;
  direction?: string;
  keywords?: string[];
  referenceNumber?: string;
  number?: string;
  senderUnitId?: string;
  ownerUnitId?: string;
  assignedToId?: string;
  senderUserId?: string;
  recipients?: Doc[];
  readByUserIds?: string[];
  readByUnitIds?: string[];
  createdAt?: Date;
};

const insertCorrespondence = async (
  input: InsertInput,
): Promise<Doc> => {
  const relations: Record<string, unknown> = {
    organization: {
      _ids: new ObjectId(input.organizationId),
      relatedRelations: { correspondences: true },
    },
    createdBy: {
      _ids: new ObjectId(input.createdById),
      relatedRelations: { createdCorrespondences: true },
    },
  };

  if (input.senderUnitId) {
    relations.senderUnit = {
      _ids: new ObjectId(input.senderUnitId),
      relatedRelations: { sentCorrespondences: true },
    };
  }

  if (input.ownerUnitId) {
    relations.ownerUnit = {
      _ids: new ObjectId(input.ownerUnitId),
      relatedRelations: { ownedCorrespondences: true },
    };
  }

  if (input.assignedToId) {
    relations.assignedTo = {
      _ids: new ObjectId(input.assignedToId),
      relatedRelations: { assignedCorrespondences: true },
    };
  }

  if (input.readByUserIds?.length) {
    relations.readByUsers = {
      _ids: input.readByUserIds.map((id) => new ObjectId(id)),
      relatedRelations: { readCorrespondences: true },
    };
  }

  if (input.readByUnitIds?.length) {
    relations.readByUnits = {
      _ids: input.readByUnitIds.map((id) => new ObjectId(id)),
      relatedRelations: { readCorrespondences: true },
    };
  }

  const doc = Object.fromEntries(
    Object.entries({
      direction: input.direction ?? "incoming",
      type: input.type ?? "letter",
      status: input.status ?? "Draft",
      priority: input.priority ?? "Normal",
      confidentiality: input.confidentiality === undefined
        ? "Internal"
        : input.confidentiality,
      subject: input.subject,
      summary: input.summary,
      content: input.content,
      keywords: input.keywords ?? [],
      referenceNumber: input.referenceNumber,
      number: input.number,
      sender: Object.fromEntries(
        Object.entries({
          kind: "internal",
          unitId: input.senderUnitId,
          userId: input.senderUserId,
        }).filter(([, value]) => value !== undefined),
      ),
      recipients: input.recipients ?? [],
      ...(input.createdAt ? { createdAt: input.createdAt } : {}),
    }).filter(([, value]) => value !== undefined),
  );

  const created = await correspondence.insertOne({
    doc,
    relations,
    projection: { _id: 1 },
  });

  return created as Doc;
};

const patchCorrespondenceRaw = async (
  id: string,
  set: Record<string, unknown>,
): Promise<void> => {
  const client = new MongoClient(MONGO_URI);
  await client.connect();
  try {
    await client.db(DB_NAME).collection("correspondence").updateOne(
      { _id: new ObjectId(id) },
      { $set: set },
    );
  } finally {
    await client.close();
  }
};

const dropTestDatabase = async (): Promise<void> => {
  const client = new MongoClient(MONGO_URI);
  await client.connect();
  await client.db(DB_NAME).dropDatabase();
  await client.close();
};

Deno.test("correspondence search, confidentiality, and paging", async (t) => {
  const managerRole: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "Manager",
  };
  const employeeRole: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "Employee",
  };
  const orgHeadRole = (organizationId: string): ActiveRole => ({
    roleId: crypto.randomUUID(),
    name: "OrgHead",
    scopeType: "organization",
    scopeId: organizationId,
  });
  const unitHeadRole = (unitId: string): ActiveRole => ({
    roleId: crypto.randomUUID(),
    name: "UnitHead",
    scopeType: "unit",
    scopeId: unitId,
  });
  const ordinaryRole: ActiveRole = {
    roleId: crypto.randomUUID(),
    name: "Ordinary",
  };
  const unitScopedEmployeeRole = (unitId: string): ActiveRole => ({
    roleId: crypto.randomUUID(),
    name: "Employee",
    scopeType: "unit",
    scopeId: unitId,
  });
  const unitScopedOrdinaryRole = (unitId: string): ActiveRole => ({
    roleId: crypto.randomUUID(),
    name: "Ordinary",
    scopeType: "unit",
    scopeId: unitId,
  });

  const managerDoc = await createUser({ label: "manager", role: managerRole });
  const organizationA = await createOrganization(idOf(managerDoc), "A");
  const organizationB = await createOrganization(idOf(managerDoc), "B");
  const unitA = await createUnit(organizationA, "A");
  const unitChild = await createUnit(organizationA, "Child", unitA);
  const unitB = await createUnit(organizationB, "B");
  const unitInbox = await createUnit(organizationA, "Inbox");
  const unitOutbox = await createUnit(organizationA, "Outbox");

  const authorDoc = await createUser({
    label: "author",
    role: employeeRole,
    unitIds: [unitA],
    organizationIds: [organizationA],
  });
  const namedDoc = await createUser({
    label: "named",
    role: employeeRole,
    unitIds: [unitA],
    organizationIds: [organizationA],
  });
  const outsiderDoc = await createUser({
    label: "outsider",
    role: employeeRole,
    unitIds: [unitA],
    organizationIds: [organizationA],
  });
  const participantDoc = await createUser({
    label: "participant",
    role: employeeRole,
    unitIds: [unitA],
    organizationIds: [organizationA],
  });
  const inboxDoc = await createUser({
    label: "inbox",
    role: employeeRole,
    unitIds: [unitInbox],
    organizationIds: [organizationA],
  });
  const outboxDoc = await createUser({
    label: "outbox",
    role: employeeRole,
    unitIds: [unitOutbox],
    organizationIds: [organizationA],
  });
  const unitHeadDoc = await createUser({
    label: "unit-head",
    role: unitHeadRole(unitA),
    unitIds: [unitA],
    organizationIds: [organizationA],
  });
  const orgHeadDoc = await createUser({
    label: "org-head",
    role: orgHeadRole(organizationA),
    unitIds: [unitA],
    organizationIds: [organizationA],
  });
  const ordinaryDoc = await createUser({
    label: "ordinary",
    role: ordinaryRole,
    unitIds: [unitA],
    organizationIds: [organizationA],
  });
  const scopedEmployeeDoc = await createUser({
    label: "scoped-employee",
    role: unitScopedEmployeeRole(unitA),
    unitIds: [unitA],
    organizationIds: [organizationA],
  });
  const scopedOrdinaryDoc = await createUser({
    label: "scoped-ordinary",
    role: unitScopedOrdinaryRole(unitA),
    unitIds: [unitA],
    organizationIds: [organizationA],
  });
  const ownerHeadDoc = await createUser({
    label: "owner-head",
    role: employeeRole,
    unitIds: [unitA],
    organizationIds: [organizationA],
  });
  const unitHeaded = await createUnit(
    organizationA,
    "Headed",
    undefined,
    idOf(ownerHeadDoc),
  );

  const managerActor = actor(managerDoc, managerRole);
  const namedActor = actor(namedDoc, employeeRole, [unitA], [organizationA]);
  const outsiderActor = actor(
    outsiderDoc,
    employeeRole,
    [unitA],
    [organizationA],
  );
  const participantActor = actor(
    participantDoc,
    employeeRole,
    [unitA],
    [organizationA],
  );
  const inboxActor = actor(
    inboxDoc,
    employeeRole,
    [unitInbox],
    [organizationA],
  );
  const outboxActor = actor(
    outboxDoc,
    employeeRole,
    [unitOutbox],
    [organizationA],
  );
  const unitHeadActor = actor(
    unitHeadDoc,
    unitHeadRole(unitA),
    [unitA],
    [organizationA],
  );
  const orgHeadActor = actor(
    orgHeadDoc,
    orgHeadRole(organizationA),
    [unitA],
    [organizationA],
  );
  const ordinaryActor = actor(
    ordinaryDoc,
    ordinaryRole,
    [unitA],
    [organizationA],
  );
  const scopedEmployeeActor = actor(
    scopedEmployeeDoc,
    unitScopedEmployeeRole(unitA),
    [unitA],
    [organizationA],
  );
  const scopedOrdinaryActor = actor(
    scopedOrdinaryDoc,
    unitScopedOrdinaryRole(unitA),
    [unitA],
    [organizationA],
  );
  const ownerHeadActor = actor(
    ownerHeadDoc,
    employeeRole,
    [unitA],
    [organizationA],
  );

  const baseCreatedAt = new Date("2026-01-01T00:00:00.000Z");
  const base = {
    organizationId: organizationA,
    createdById: idOf(authorDoc),
    senderUnitId: unitA,
    ownerUnitId: unitA,
  };

  try {
    await t.step(
      "searches every indexed field case-insensitively",
      async () => {
        await insertCorrespondence({
          ...base,
          subject: "Zqx subject only",
        });
        await insertCorrespondence({
          ...base,
          subject: "Other subject",
          content: "Zqx content only",
        });
        await insertCorrespondence({
          ...base,
          subject: "Other subject",
          summary: "Zqx summary only",
        });
        await insertCorrespondence({
          ...base,
          subject: "Other subject",
          referenceNumber: "Zqx-REF-1",
        });
        await insertCorrespondence({
          ...base,
          subject: "Other subject",
          number: "Zqx-2026-0001",
        });
        await insertCorrespondence({
          ...base,
          subject: "Other subject",
          keywords: ["ZqxKeyword"],
        });

        const all = await listCorrespondences(managerActor, {
          search: "Zqx",
          limit: 100,
        });
        assertEquals(all.length, 6);

        const byCase = await listCorrespondences(managerActor, {
          search: "zqx SUBJECT",
          limit: 100,
        });
        assertEquals(byCase.length, 1);
        assertEquals(byCase[0].subject, "Zqx subject only");

        const byKeyword = await listCorrespondences(managerActor, {
          search: "zqxkeyword",
          limit: 100,
        });
        assertEquals(byKeyword.length, 1);
        assertEquals(byKeyword[0].subject, "Other subject");
      },
    );

    await t.step("escapes regex metacharacters", async () => {
      await insertCorrespondence({
        ...base,
        subject: "Literal .* marker",
      });
      await insertCorrespondence({
        ...base,
        subject: "Unrelated marker",
      });

      const literal = await listCorrespondences(managerActor, {
        search: ".*",
        limit: 100,
      });
      assertEquals(literal.length, 1);
      assertEquals(literal[0].subject, "Literal .* marker");

      const paren = await listCorrespondences(managerActor, {
        search: "(",
        limit: 100,
      });
      assertEquals(Array.isArray(paren), true);

      await insertCorrespondence({
        ...base,
        subject: "Literal [ bracket",
      });
      const bracket = await listCorrespondences(managerActor, {
        search: "[",
        limit: 100,
      });
      assertEquals(bracket.length, 1);
      assertEquals(bracket[0].subject, "Literal [ bracket");
    });

    await t.step("caps search terms at 200 characters", async () => {
      await insertCorrespondence({
        ...base,
        subject: "Q".repeat(200),
      });
      await insertCorrespondence({
        ...base,
        subject: "Q".repeat(201),
      });

      const capped = await listCorrespondences(managerActor, {
        search: "Q".repeat(250),
        limit: 100,
      });
      assertEquals(capped.length, 2);
    });

    await t.step("ANDs search with filters and date range", async () => {
      await insertCorrespondence({
        ...base,
        subject: "Combo match",
        status: "Registered",
        type: "letter",
        priority: "High",
        confidentiality: "Internal",
        ownerUnitId: unitA,
        createdAt: new Date("2026-02-01T00:00:00.000Z"),
      });
      await insertCorrespondence({
        ...base,
        subject: "Combo match",
        status: "Draft",
        type: "report",
        priority: "Low",
        confidentiality: "Public",
        ownerUnitId: unitB,
        createdAt: new Date("2026-03-01T00:00:00.000Z"),
      });

      const filtered = await listCorrespondences(managerActor, {
        search: "Combo",
        status: "Registered",
        type: "letter",
        priority: "High",
        confidentiality: "Internal",
        ownerUnitId: unitA,
        fromDate: new Date("2026-01-15T00:00:00.000Z"),
        toDate: new Date("2026-02-15T00:00:00.000Z"),
        limit: 100,
      });

      assertEquals(filtered.length, 1);
      assertEquals(filtered[0].status, "Registered");
    });

    await t.step("sorts with a whitelist and paginates stably", async () => {
      const pageDocs: string[] = [];
      for (let index = 1; index <= 5; index += 1) {
        const created = await insertCorrespondence({
          ...base,
          subject: `PageTok ${index}`,
          createdAt: new Date(baseCreatedAt.getTime() + index * 1000),
        });
        pageDocs.push(idOf(created));
      }

      const first = await listCorrespondences(managerActor, {
        search: "PageTok",
        sortBy: "createdAt",
        sortOrder: "asc",
        limit: 2,
        page: 1,
      });
      const second = await listCorrespondences(managerActor, {
        search: "PageTok",
        sortBy: "createdAt",
        sortOrder: "asc",
        limit: 2,
        page: 2,
      });
      const third = await listCorrespondences(managerActor, {
        search: "PageTok",
        sortBy: "createdAt",
        sortOrder: "asc",
        limit: 2,
        page: 3,
      });

      const ids = [...first, ...second, ...third].map((row) => idOf(row));
      assertEquals(ids.length, 5);
      assertEquals(new Set(ids).size, 5);
      assertEquals(ids, pageDocs);

      const descending = await listCorrespondences(managerActor, {
        search: "PageTok",
        sortBy: "createdAt",
        sortOrder: "desc",
        limit: 100,
      });
      assertEquals(
        descending.map((row) => idOf(row)),
        [...pageDocs].reverse(),
      );

      const bySubject = await listCorrespondences(managerActor, {
        search: "PageTok",
        sortBy: "subject",
        sortOrder: "asc",
        limit: 100,
      });
      assertEquals(
        bySubject.map((row) => row.subject),
        pageDocs.map((_, index) => `PageTok ${index + 1}`),
      );

      const byId = await listCorrespondences(managerActor, {
        search: "PageTok",
        sortBy: "_id",
        sortOrder: "asc",
        limit: 100,
      });
      assertEquals(
        byId.map((row) => idOf(row)),
        [...pageDocs].sort(),
      );

      const invalid = await listCorrespondences(managerActor, {
        search: "PageTok",
        sortBy: "$where",
        limit: 100,
      });
      const fallback = await listCorrespondences(managerActor, {
        search: "PageTok",
        limit: 100,
      });
      assertEquals(
        invalid.map((row) => idOf(row)),
        fallback.map((row) => idOf(row)),
      );
    });

    await t.step("clamps pagination inputs before skip and limit", async () => {
      const all = await listCorrespondences(managerActor, {
        search: "PageTok",
        sortBy: "createdAt",
        sortOrder: "asc",
        limit: 100,
      });
      const allIds = all.map((row) => idOf(row));
      assertEquals(allIds.length, 5);

      for (const page of [0, -3, 1.9]) {
        const rows = await listCorrespondences(managerActor, {
          search: "PageTok",
          sortBy: "createdAt",
          sortOrder: "asc",
          limit: 2,
          page,
        });
        assertEquals(rows.map((row) => idOf(row)), allIds.slice(0, 2));
      }

      const zeroLimit = await listCorrespondences(managerActor, {
        search: "PageTok",
        sortBy: "createdAt",
        sortOrder: "asc",
        limit: 0,
        page: 1,
      });
      assertEquals(zeroLimit.map((row) => idOf(row)), allIds.slice(0, 1));

      const fractionalLimit = await listCorrespondences(managerActor, {
        search: "PageTok",
        sortBy: "createdAt",
        sortOrder: "asc",
        limit: 2.9,
        page: 1,
      });
      assertEquals(
        fractionalLimit.map((row) => idOf(row)),
        allIds.slice(0, 2),
      );

      const fractionalPage = await listCorrespondences(managerActor, {
        search: "PageTok",
        sortBy: "createdAt",
        sortOrder: "asc",
        limit: 2,
        page: 2.9,
      });
      assertEquals(
        fractionalPage.map((row) => idOf(row)),
        allIds.slice(2, 4),
      );

      const negativeSkip = await listCorrespondences(managerActor, {
        search: "PageTok",
        sortBy: "createdAt",
        sortOrder: "asc",
        limit: 2,
        skip: -5,
      });
      assertEquals(
        negativeSkip.map((row) => idOf(row)),
        allIds.slice(0, 2),
      );

      const fractionalSkip = await listCorrespondences(managerActor, {
        search: "PageTok",
        sortBy: "createdAt",
        sortOrder: "asc",
        limit: 2,
        skip: 1.7,
      });
      assertEquals(
        fractionalSkip.map((row) => idOf(row)),
        allIds.slice(1, 3),
      );

      const hugeLimit = await listCorrespondences(managerActor, {
        search: "PageTok",
        limit: 1000,
        page: 1,
      });
      assertEquals(hugeLimit.length, 5);
    });

    await t.step("count matches list for the same filters", async () => {
      const filter = {
        search: "PageTok",
        status: "Draft",
        limit: 2,
        page: 2,
      };
      const list = await listCorrespondences(managerActor, filter);
      const count = await countCorrespondences(managerActor, filter);
      assertEquals(count, 5);
      assertEquals(list.length, 2);
    });

    await t.step(
      "confidentiality filter excludes non-participants at the DB level",
      async () => {
        await insertCorrespondence({
          ...base,
          subject: "SecretDoc named",
          confidentiality: "Secret",
          recipients: [
            { kind: "to", userId: idOf(namedDoc), unitId: unitA },
          ],
        });
        await insertCorrespondence({
          ...base,
          subject: "ConfDoc participant",
          confidentiality: "Confidential",
          recipients: [
            { kind: "to", userId: idOf(participantDoc), unitId: unitB },
          ],
          readByUserIds: [idOf(outsiderDoc)],
          senderUnitId: unitB,
          ownerUnitId: unitB,
        });
        await insertCorrespondence({
          ...base,
          subject: "ConfUnitDoc owner",
          confidentiality: "Confidential",
          recipients: [{ kind: "to", unitId: unitB }],
          ownerUnitId: unitA,
        });

        const secretOutsider = await listCorrespondences(outsiderActor, {
          search: "SecretDoc",
          limit: 100,
        });
        assertEquals(secretOutsider.length, 0);

        const secretNamed = await listCorrespondences(namedActor, {
          search: "SecretDoc",
          limit: 100,
        });
        assertEquals(secretNamed.length, 1);

        const secretOrgHead = await listCorrespondences(orgHeadActor, {
          search: "SecretDoc",
          limit: 100,
        });
        assertEquals(secretOrgHead.length, 1);

        const confOutsider = await listCorrespondences(outsiderActor, {
          search: "ConfDoc",
          limit: 100,
        });
        assertEquals(confOutsider.length, 0);

        const confParticipant = await listCorrespondences(participantActor, {
          search: "ConfDoc",
          limit: 100,
        });
        assertEquals(confParticipant.length, 1);

        const confUnitHead = await listCorrespondences(unitHeadActor, {
          search: "ConfUnitDoc",
          limit: 100,
        });
        assertEquals(confUnitHead.length, 1);
      },
    );

    await t.step("treats null confidentiality as Internal", async () => {
      await insertCorrespondence({
        ...base,
        subject: "NullConfTok",
        confidentiality: null,
        readByUserIds: [idOf(outsiderDoc)],
        senderUnitId: unitB,
        ownerUnitId: unitB,
      });

      const rows = await listCorrespondences(outsiderActor, {
        search: "NullConfTok",
        limit: 100,
      });
      assertEquals(rows.length, 1);
    });

    await t.step(
      "grants owner-unit heads and enforces Ordinary/Secret boundaries",
      async () => {
        await insertCorrespondence({
          ...base,
          subject: "SecretCreatorTok",
          confidentiality: "Secret",
          createdById: idOf(outsiderDoc),
          assignedToId: idOf(outsiderDoc),
        });
        const secretByCreator = await listCorrespondences(outsiderActor, {
          search: "SecretCreatorTok",
          limit: 100,
        });
        assertEquals(secretByCreator.length, 0);

        await insertCorrespondence({
          ...base,
          subject: "OrdinaryTok named",
          confidentiality: "Secret",
          recipients: [
            { kind: "to", userId: idOf(ordinaryDoc), unitId: unitA },
          ],
        });
        await insertCorrespondence({
          ...base,
          subject: "OrdinaryTok creator",
          confidentiality: "Secret",
          createdById: idOf(ordinaryDoc),
          assignedToId: idOf(ordinaryDoc),
        });
        await insertCorrespondence({
          ...base,
          subject: "OrdinaryConfTok",
          confidentiality: "Confidential",
          recipients: [
            { kind: "to", userId: idOf(ordinaryDoc), unitId: unitA },
          ],
        });

        const ordinarySecret = await listCorrespondences(ordinaryActor, {
          search: "OrdinaryTok",
          limit: 100,
        });
        assertEquals(ordinarySecret.length, 1);
        assertEquals(ordinarySecret[0].subject, "OrdinaryTok named");

        const ordinaryConfidential = await listCorrespondences(
          ordinaryActor,
          { search: "OrdinaryConfTok", limit: 100 },
        );
        assertEquals(ordinaryConfidential.length, 1);

        await insertCorrespondence({
          ...base,
          subject: "OwnerHeadTok granted",
          confidentiality: "Confidential",
          ownerUnitId: unitHeaded,
          senderUnitId: unitHeaded,
          recipients: [{ kind: "to", unitId: unitB }],
          readByUserIds: [idOf(ownerHeadDoc)],
        });
        await insertCorrespondence({
          ...base,
          subject: "OwnerHeadTok denied",
          confidentiality: "Confidential",
          ownerUnitId: unitHeaded,
          senderUnitId: unitHeaded,
          recipients: [{ kind: "to", unitId: unitB }],
          readByUserIds: [idOf(outsiderDoc)],
        });

        const ownerHeadRows = await listCorrespondences(ownerHeadActor, {
          search: "OwnerHeadTok",
          limit: 100,
        });
        assertEquals(ownerHeadRows.length, 1);
        assertEquals(ownerHeadRows[0].subject, "OwnerHeadTok granted");

        const ownerHeadOther = await listCorrespondences(outsiderActor, {
          search: "OwnerHeadTok",
          limit: 100,
        });
        assertEquals(ownerHeadOther.length, 0);
      },
    );

    await t.step(
      "keeps in-memory confidentiality for unit-scoped non-head roles",
      async () => {
        const fallbackChild = await insertCorrespondence({
          ...base,
          subject: "FallbackTok child",
          confidentiality: "Confidential",
          ownerUnitId: unitChild,
          senderUnitId: unitChild,
          recipients: [{ kind: "to", unitId: unitChild }],
          readByUserIds: [idOf(scopedEmployeeDoc), idOf(scopedOrdinaryDoc)],
        });
        await patchCorrespondenceRaw(idOf(fallbackChild), {
          "ownerUnit.parentUnit": { _id: new ObjectId(unitA) },
          "senderUnit.parentUnit": { _id: new ObjectId(unitA) },
        });
        await insertCorrespondence({
          ...base,
          subject: "FallbackTok foreign",
          confidentiality: "Confidential",
          ownerUnitId: unitB,
          senderUnitId: unitB,
          recipients: [{ kind: "to", unitId: unitB }],
          readByUserIds: [idOf(scopedEmployeeDoc), idOf(scopedOrdinaryDoc)],
        });

        for (const scopedActor of [scopedEmployeeActor, scopedOrdinaryActor]) {
          const rows = await listCorrespondences(scopedActor, {
            search: "FallbackTok",
            limit: 100,
          });
          assertEquals(rows.length, 1);
          assertEquals(rows[0].subject, "FallbackTok child");
        }
      },
    );

    await t.step(
      "inbox and outbox totals count all matches before paging",
      async () => {
        for (let index = 1; index <= 3; index += 1) {
          await insertCorrespondence({
            ...base,
            subject: `InboxTok ${index}`,
            senderUnitId: unitInbox,
            ownerUnitId: unitInbox,
            assignedToId: idOf(inboxDoc),
          });
          await insertCorrespondence({
            ...base,
            subject: `OutboxTok ${index}`,
            createdById: idOf(outboxDoc),
            senderUnitId: unitOutbox,
            ownerUnitId: unitOutbox,
          });
        }

        const inboxFirst = await getCorrespondenceInbox(inboxActor, {
          filter: "all",
          limit: 2,
          page: 1,
        });
        assertEquals(inboxFirst.total, 3);
        assertEquals(inboxFirst.items.length, 2);

        const inboxSecond = await getCorrespondenceInbox(inboxActor, {
          filter: "all",
          limit: 2,
          page: 2,
        });
        assertEquals(inboxSecond.total, 3);
        assertEquals(inboxSecond.items.length, 1);

        const outboxFirst = await getCorrespondenceOutbox(outboxActor, {
          limit: 2,
          page: 1,
        });
        assertEquals(outboxFirst.total, 3);
        assertEquals(outboxFirst.items.length, 2);

        const outboxSecond = await getCorrespondenceOutbox(outboxActor, {
          limit: 2,
          page: 2,
        });
        assertEquals(outboxSecond.total, 3);
        assertEquals(outboxSecond.items.length, 1);

        const inboxIds = [...inboxFirst.items, ...inboxSecond.items].map(
          (row) => idOf(row),
        );
        assertEquals(new Set(inboxIds).size, 3);

        const outboxIds = [...outboxFirst.items, ...outboxSecond.items].map(
          (row) => idOf(row),
        );
        assertEquals(new Set(outboxIds).size, 3);
      },
    );

    await t.step(
      "confidential inbox and outbox totals equal the filtered count",
      async () => {
        await insertCorrespondence({
          ...base,
          subject: "InboxConfTok named",
          confidentiality: "Confidential",
          assignedToId: idOf(inboxDoc),
          recipients: [
            { kind: "to", userId: idOf(inboxDoc), unitId: unitInbox },
          ],
          senderUnitId: unitInbox,
          ownerUnitId: unitInbox,
        });
        await insertCorrespondence({
          ...base,
          subject: "InboxConfTok unit",
          confidentiality: "Confidential",
          assignedToId: idOf(inboxDoc),
          senderUnitId: unitInbox,
          ownerUnitId: unitInbox,
        });
        await insertCorrespondence({
          ...base,
          subject: "InboxSecretTok named",
          confidentiality: "Secret",
          assignedToId: idOf(inboxDoc),
          recipients: [
            { kind: "to", userId: idOf(inboxDoc), unitId: unitInbox },
          ],
          senderUnitId: unitInbox,
          ownerUnitId: unitInbox,
        });
        await insertCorrespondence({
          ...base,
          subject: "InboxSecretTok hidden",
          confidentiality: "Secret",
          assignedToId: idOf(inboxDoc),
          senderUnitId: unitInbox,
          ownerUnitId: unitInbox,
        });

        const inboxItems: Doc[] = [];
        let inboxPage = 1;
        let inboxTotal = 0;
        do {
          const result = await getCorrespondenceInbox(inboxActor, {
            filter: "all",
            limit: 2,
            page: inboxPage,
          });
          inboxTotal = result.total;
          inboxItems.push(...result.items);
          inboxPage += 1;
        } while (inboxItems.length < inboxTotal && inboxPage < 20);

        assertEquals(inboxTotal, 6);
        assertEquals(inboxItems.length, inboxTotal);
        assertEquals(new Set(inboxItems.map((row) => idOf(row))).size, 6);

        await insertCorrespondence({
          ...base,
          subject: "OutboxConfTok",
          confidentiality: "Confidential",
          createdById: idOf(outboxDoc),
          senderUnitId: unitOutbox,
          ownerUnitId: unitOutbox,
        });
        await insertCorrespondence({
          ...base,
          subject: "OutboxSecretTok named",
          confidentiality: "Secret",
          createdById: idOf(outboxDoc),
          recipients: [
            { kind: "to", userId: idOf(outboxDoc), unitId: unitOutbox },
          ],
          senderUnitId: unitOutbox,
          ownerUnitId: unitOutbox,
        });
        await insertCorrespondence({
          ...base,
          subject: "OutboxSecretTok hidden",
          confidentiality: "Secret",
          createdById: idOf(outboxDoc),
          senderUnitId: unitOutbox,
          ownerUnitId: unitOutbox,
        });

        const outboxItems: Doc[] = [];
        let outboxPage = 1;
        let outboxTotal = 0;
        do {
          const result = await getCorrespondenceOutbox(outboxActor, {
            limit: 2,
            page: outboxPage,
          });
          outboxTotal = result.total;
          outboxItems.push(...result.items);
          outboxPage += 1;
        } while (outboxItems.length < outboxTotal && outboxPage < 20);

        assertEquals(outboxTotal, 5);
        assertEquals(outboxItems.length, outboxTotal);
        assertEquals(new Set(outboxItems.map((row) => idOf(row))).size, 5);
      },
    );

    assert(true);
  } finally {
    await dropTestDatabase();
  }
});
