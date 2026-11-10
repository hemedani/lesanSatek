/**
 * Tests for the correspondence AI provider and routing advisor.
 *
 * The AI provider tests are pure and never touch the network. The routing
 * advisor tests use a throwaway database and are dropped in the `finally`
 * block.
 *
 * Run with: deno test --allow-all tests/correspondence/ai_test.ts
 */
import { assert, assertEquals, assertRejects } from "@std/assert";
import { MongoClient, ObjectId } from "lesan";
import {
  type CorrespondenceAIProvider,
  getCorrespondenceAIProvider,
  RemoteCorrespondenceAIProvider,
  RuleBasedCorrespondenceAIProvider,
  setCorrespondenceAIProviderForTest,
} from "../../utils/correspondenceAI.ts";
import { suggestRouting } from "../../utils/correspondenceRoutingAdvisor.ts";

const RUN_ID = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const DB_NAME = `lesanSatek_test_correspondence_ai_${RUN_ID}`;
const MONGO_URI = Deno.env.get("MONGO_URI") || "mongodb://127.0.0.1:27017/";

Deno.env.set("MONGO_DB", DB_NAME);
Deno.env.set("APP_PORT", "0");
Deno.env.set("ENV", "test");
Deno.env.delete("CORRESPONDENCE_AI_PROVIDER");

type Doc = Record<string, unknown>;

const idOf = (doc: Doc | null | undefined): string => String(doc?._id ?? "");

Deno.test("rule-based correspondence AI provider", async (t) => {
  const provider = new RuleBasedCorrespondenceAIProvider();

  await t.step("classifies Persian urgent confidential requests", async () => {
    const result = await provider.classify({
      subject: "درخواست فوری محرمانه",
      categories: [],
    });

    assertEquals(result.type, "request");
    assertEquals(result.priority, "Urgent");
    assertEquals(result.confidentiality, "Confidential");
    assert(result.confidence >= 0 && result.confidence <= 1);
    assert(result.keywords.includes("درخواست"));
    assert(result.keywords.includes("فوری"));
    assert(result.keywords.includes("محرمانه"));
  });

  await t.step("applies English type precedence", async () => {
    const result = await provider.classify({
      subject: "Urgent confidential complaint report",
      categories: [],
    });

    assertEquals(result.type, "complaint");
    assertEquals(result.priority, "Urgent");
    assertEquals(result.confidentiality, "Confidential");
  });

  await t.step("matches the best category by keyword hits", async () => {
    const result = await provider.classify({
      subject: "Quarterly budget review",
      categories: [
        { _id: "category-finance", name: "Finance", keywords: ["budget"] },
        { _id: "category-travel", name: "Travel", keywords: ["trip"] },
      ],
    });

    assertEquals(result.categoryId, "category-finance");
    assert(result.keywords.includes("budget"));
  });

  await t.step("breaks category ties by name ascending", async () => {
    const result = await provider.classify({
      subject: "alpha",
      categories: [
        { _id: "category-z", name: "Zeta", keywords: ["alpha"] },
        { _id: "category-a", name: "Alpha", keywords: ["alpha"] },
      ],
    });

    assertEquals(result.categoryId, "category-a");
  });

  await t.step("is deterministic across repeated classifications", async () => {
    const input = {
      subject: "Urgent request about budget and inventory",
      content: "Please review reference: AB-123 on 2024-05-01.",
      categories: [
        { _id: "category-a", name: "Finance", keywords: ["budget"] },
      ],
    };

    assertEquals(
      await provider.classify(input),
      await provider.classify(input),
    );
  });

  await t.step("extracts amounts, dates, and references", async () => {
    const result = await provider.classify({
      subject: "Payment 1,200,000 ریال on 2024-05-01 ref: AB-123",
      categories: [],
    });

    assert(
      result.entities.some((entity) =>
        entity.type === "amount" && entity.value.includes("1,200,000")
      ),
    );
    assert(
      result.entities.some((entity) =>
        entity.type === "date" && entity.value === "2024-05-01"
      ),
    );
    assert(
      result.entities.some((entity) =>
        entity.type === "reference" && entity.value === "AB-123"
      ),
    );
  });

  await t.step("summarizes deterministically", async () => {
    assertEquals(
      await provider.summarize({ subject: "Subject", content: "" }),
      "Subject",
    );
    assertEquals(
      await provider.summarize({
        subject: "Subject",
        content: "First sentence. Second sentence.",
      }),
      "First sentence…",
    );
    assertEquals(
      await provider.summarize({
        subject: "Subject",
        content: `${"x".repeat(250)}`,
      }),
      `${"x".repeat(200)}…`,
    );
    assertEquals(
      await provider.summarize({
        subject: "Subject",
        content: "  Short   sentence ",
      }),
      "Short sentence",
    );
  });

  await t.step("drafts a deterministic reply", async () => {
    const reply = await provider.draftReply({
      correspondence: { subject: "Budget" },
    });

    assertEquals(reply.subject, "Re: Budget");
    assertEquals(reply.body, "پاسخ به نامه: Budget");

    const instructed = await provider.draftReply({
      correspondence: { subject: "Budget" },
      instruction: "Approved",
    });

    assertEquals(instructed.subject, "Re: Budget");
    assertEquals(instructed.body, "Approved");
  });

  await t.step(
    "default provider is rule-based and suffices routing on its own",
    async () => {
      const defaultProvider = getCorrespondenceAIProvider();
      const suggestions = await defaultProvider.suggestRouting({
        correspondence: { subject: "Test" },
        units: [],
      });

      assertEquals(suggestions, []);
    },
  );
});

Deno.test("remote correspondence AI provider guards and normalization", async (t) => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  const payloads: Record<string, unknown>[] = [];

  const respond = (body: Record<string, unknown>) => {
    calls++;
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
  };

  globalThis.fetch = ((...args: Parameters<typeof fetch>) => {
    const init = args[1] as RequestInit | undefined;
    payloads.push(
      init?.body
        ? JSON.parse(String(init.body)) as Record<string, unknown>
        : {},
    );
    return respond({
      result: {
        confidence: 0.8,
        keywords: ["urgent"],
        entities: [],
      },
    });
  }) as typeof fetch;

  Deno.env.set("CORRESPONDENCE_AI_URL", "https://ai.invalid/endpoint");

  try {
    const remote = new RemoteCorrespondenceAIProvider();

    await t.step(
      "classify refuses Secret input before any network request",
      async () => {
        await assertRejects(
          () =>
            remote.classify({
              subject: "Secret subject",
              categories: [],
              confidentiality: "Secret",
            }),
          Error,
          "Secret",
        );

        assertEquals(calls, 0);
      },
    );

    await t.step(
      "summarize refuses Secret input before any network request",
      async () => {
        await assertRejects(
          () =>
            remote.summarize({
              subject: "Secret subject",
              content: "Secret content",
              confidentiality: "Secret",
            }),
          Error,
          "Secret",
        );

        assertEquals(calls, 0);
      },
    );

    await t.step(
      "non-Secret classify still posts to the remote endpoint",
      async () => {
        const result = await remote.classify({
          subject: "Urgent request",
          categories: [],
          confidentiality: "Internal",
        });

        assertEquals(calls, 1);
        assertEquals(result.confidence, 0.8);
        assertEquals(payloads[0].task, "classify");
      },
    );

    await t.step(
      "normalizes unknown enum values from remote responses",
      async () => {
        calls = 0;
        globalThis.fetch = ((...args: Parameters<typeof fetch>) => {
          const init = args[1] as RequestInit | undefined;
          payloads.push(
            init?.body
              ? JSON.parse(String(init.body)) as Record<string, unknown>
              : {},
          );
          return respond({
            result: {
              type: "bogus",
              priority: "HyperUrgent",
              confidentiality: "TopSecret",
              confidence: 0.5,
              keywords: ["x"],
              entities: [],
            },
          });
        }) as typeof fetch;

        const result = await remote.classify({
          subject: "Bogus response",
          categories: [],
        });

        assertEquals(result.type, undefined);
        assertEquals(result.priority, undefined);
        assertEquals(result.confidentiality, undefined);
        assertEquals(result.confidence, 0.5);
      },
    );

    await t.step(
      "keeps valid enum values from remote responses",
      async () => {
        calls = 0;
        globalThis.fetch = ((...args: Parameters<typeof fetch>) => {
          const init = args[1] as RequestInit | undefined;
          payloads.push(
            init?.body
              ? JSON.parse(String(init.body)) as Record<string, unknown>
              : {},
          );
          return respond({
            result: {
              type: "request",
              priority: "High",
              confidentiality: "Confidential",
              confidence: 0.6,
              keywords: [],
              entities: [],
            },
          });
        }) as typeof fetch;

        const result = await remote.classify({
          subject: "Valid response",
          categories: [],
        });

        assertEquals(result.type, "request");
        assertEquals(result.priority, "High");
        assertEquals(result.confidentiality, "Confidential");
      },
    );
  } finally {
    globalThis.fetch = originalFetch;
    Deno.env.delete("CORRESPONDENCE_AI_URL");
  }
});

Deno.test("correspondence routing advisor (integration)", async (t) => {
  const mod = await import("../../mod.ts") as unknown as {
    user: {
      insertOne: (args: unknown) => Promise<Doc | null>;
    };
    organization: {
      insertOne: (args: unknown) => Promise<Doc | null>;
    };
    unit: {
      insertOne: (args: unknown) => Promise<Doc | null>;
    };
    correspondence: {
      insertOne: (args: unknown) => Promise<Doc | null>;
      findOne: (args: unknown) => Promise<Doc | null>;
    };
    correspondenceRouting: {
      insertOne: (args: unknown) => Promise<Doc | null>;
    };
    correspondenceCategory: {
      insertOne: (args: unknown) => Promise<Doc | null>;
      findOne: (args: unknown) => Promise<Doc | null>;
    };
  };

  const { user, organization, unit, correspondence, correspondenceRouting } =
    mod;
  const { correspondenceCategory } = mod;
  const { createCorrespondenceIndexes } = await import("../../models/mod.ts");

  const createUser = async (label: string): Promise<string> => {
    const created = await user.insertOne({
      doc: {
        first_name: "Advisor",
        last_name: label,
        gender: "Male",
        mobile: `0912${
          String(Math.floor(Math.random() * 1e7)).padStart(7, "0")
        }`,
        email: `correspondence_ai_${label}_${RUN_ID}@example.com`,
        password: "not-used",
        isGhost: false,
        roles: [{ roleId: crypto.randomUUID(), name: "Manager" }],
      },
      projection: { _id: 1 },
    });

    return idOf(created);
  };

  const createOrganization = async (
    creatorId: string,
    label: string,
  ): Promise<string> => {
    const created = await organization.insertOne({
      doc: {
        name: `AI Org ${label}`,
        enName: `AI Org ${label}`,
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

  const createUnit = async (options: {
    organizationId: string;
    name: string;
    type: string;
    parentUnitId?: string;
    headId?: string;
    isActive?: boolean;
  }): Promise<string> => {
    const relations: Record<string, unknown> = {
      organization: {
        _ids: new ObjectId(options.organizationId),
        relatedRelations: { units: true },
      },
    };

    if (options.parentUnitId) {
      relations.parentUnit = {
        _ids: new ObjectId(options.parentUnitId),
        relatedRelations: { subUnits: true },
      };
    }

    if (options.headId) {
      relations.head = {
        _ids: new ObjectId(options.headId),
        relatedRelations: {},
      };
    }

    const created = await unit.insertOne({
      doc: {
        name: options.name,
        enName: options.name,
        type: options.type,
        isActive: options.isActive ?? true,
      },
      relations,
      projection: { _id: 1 },
    });

    return idOf(created);
  };

  const dropTestDatabase = async (): Promise<void> => {
    const client = new MongoClient(MONGO_URI);
    await client.connect();
    await client.db(DB_NAME).dropDatabase();
    await client.close();
  };

  await createCorrespondenceIndexes();

  try {
    await t.step(
      "ranks active organization units with explainable signals",
      async () => {
        const managerId = await createUser("manager");
        const organizationId = await createOrganization(
          managerId,
          "primary",
        );
        const foreignManagerId = await createUser("foreign-manager");
        const foreignOrganizationId = await createOrganization(
          foreignManagerId,
          "foreign",
        );

        const senderUnitId = await createUnit({
          organizationId,
          name: "Sender",
          type: "General",
        });
        const financeUnitId = await createUnit({
          organizationId,
          name: "Finance",
          type: "Finance",
          headId: managerId,
        });
        const warehouseUnitId = await createUnit({
          organizationId,
          name: "Warehouse",
          type: "Warehouse",
          parentUnitId: senderUnitId,
        });
        const inactiveUnitId = await createUnit({
          organizationId,
          name: "Inactive Finance",
          type: "Finance",
          isActive: false,
        });
        const foreignUnitId = await createUnit({
          organizationId: foreignOrganizationId,
          name: "Foreign Finance",
          type: "Finance",
        });

        const category = await correspondenceCategory.insertOne({
          doc: {
            name: "Budget",
            keywords: ["budget"],
            isActive: true,
          },
          relations: {
            organization: {
              _ids: new ObjectId(organizationId),
              relatedRelations: { correspondenceCategories: true },
            },
            createdBy: {
              _ids: new ObjectId(managerId),
              relatedRelations: { createdCorrespondenceCategories: true },
            },
            defaultAssigneeUnit: {
              _ids: new ObjectId(financeUnitId),
              relatedRelations: { defaultCorrespondenceCategories: true },
            },
          },
          projection: { _id: 1 },
        });

        const correspondenceDoc = await correspondence.insertOne({
          doc: {
            direction: "incoming",
            type: "request",
            status: "Registered",
            priority: "Normal",
            confidentiality: "Internal",
            subject: "Please review the budget and payment request",
            content: "This request concerns the annual budget and payment.",
            keywords: ["budget", "payment"],
            sender: { kind: "internal", unitId: senderUnitId },
          },
          relations: {
            organization: {
              _ids: new ObjectId(organizationId),
              relatedRelations: { correspondences: true },
            },
            createdBy: {
              _ids: new ObjectId(managerId),
              relatedRelations: { createdCorrespondences: true },
            },
            senderUnit: {
              _ids: new ObjectId(senderUnitId),
              relatedRelations: { sentCorrespondences: true },
            },
            category: {
              _ids: new ObjectId(idOf(category)),
              relatedRelations: { correspondences: true },
            },
          },
        });

        assert(correspondenceDoc);

        const createRouting = async (
          toUnitId: string,
          status: string,
        ): Promise<void> => {
          await correspondenceRouting.insertOne({
            doc: {
              action: "refer",
              status,
              sequence: 1,
            },
            relations: {
              correspondence: {
                _ids: new ObjectId(idOf(correspondenceDoc)),
                relatedRelations: { routings: true },
              },
              fromUnit: {
                _ids: new ObjectId(senderUnitId),
                relatedRelations: { outgoingRoutings: true },
              },
              fromUser: {
                _ids: new ObjectId(managerId),
                relatedRelations: { sentRoutings: true },
              },
              toUnit: {
                _ids: new ObjectId(toUnitId),
                relatedRelations: { incomingRoutings: true },
              },
            },
          });
        };

        await createRouting(warehouseUnitId, "done");
        await createRouting(warehouseUnitId, "done");
        await createRouting(financeUnitId, "pending");
        await createRouting(financeUnitId, "pending");
        await createRouting(financeUnitId, "pending");

        const activeRole = {
          roleId: crypto.randomUUID(),
          name: "Manager" as const,
        };

        const storedCorrespondence = await correspondence.findOne({
          filters: { _id: new ObjectId(idOf(correspondenceDoc)) },
        });
        assert(storedCorrespondence);

        const suggestions = await suggestRouting({
          correspondence: storedCorrespondence,
          organizationId,
          activeRole,
          user: { _id: managerId, isGhost: false },
        });

        assertEquals(suggestions[0]?.unitId, financeUnitId);
        assertEquals(
          suggestions.every((suggestion) =>
            suggestion.unitId !== warehouseUnitId || suggestion.score <
              suggestions[0].score
          ),
          true,
        );

        const financeReason = suggestions[0]?.reason ?? "";
        assert(financeReason.includes("category default assignee"));
        assert(financeReason.includes("finance unit"));
        assert(financeReason.includes("unit head"));
        assert(financeReason.includes("workload -3"));

        const warehouse = suggestions.find((suggestion) =>
          suggestion.unitId === warehouseUnitId
        );
        assert(warehouse);
        assert((warehouse?.reason ?? "").includes("+2 history"));
        assert((warehouse?.reason ?? "").includes("sender subtree"));

        const unitIds = suggestions.map((suggestion) => suggestion.unitId);
        assert(!unitIds.includes(inactiveUnitId));
        assert(!unitIds.includes(foreignUnitId));

        assertEquals(
          (await suggestRouting({
            correspondence: storedCorrespondence,
            organizationId,
            activeRole,
            user: { _id: managerId, isGhost: false },
            limit: 1,
          })).length,
          1,
        );
      },
    );

    await t.step(
      "AI provider results replace deterministic scores for org units only",
      async () => {
        const managerId = await createUser("ai-manager");
        const organizationId = await createOrganization(
          managerId,
          "ai-override",
        );
        const foreignManagerId = await createUser("ai-foreign-manager");
        const foreignOrganizationId = await createOrganization(
          foreignManagerId,
          "ai-foreign",
        );

        const senderUnitId = await createUnit({
          organizationId,
          name: "Sender",
          type: "General",
        });
        const financeUnitId = await createUnit({
          organizationId,
          name: "Finance",
          type: "Finance",
        });
        const warehouseUnitId = await createUnit({
          organizationId,
          name: "Warehouse",
          type: "Warehouse",
        });
        const inactiveUnitId = await createUnit({
          organizationId,
          name: "Inactive Warehouse",
          type: "Warehouse",
          isActive: false,
        });
        const foreignUnitId = await createUnit({
          organizationId: foreignOrganizationId,
          name: "Foreign Warehouse",
          type: "Warehouse",
        });

        const correspondenceDoc = await correspondence.insertOne({
          doc: {
            direction: "incoming",
            type: "letter",
            status: "Registered",
            subject: "Unclassified letter",
            sender: { kind: "internal", unitId: senderUnitId },
          },
          relations: {
            organization: {
              _ids: new ObjectId(organizationId),
              relatedRelations: { correspondences: true },
            },
            createdBy: {
              _ids: new ObjectId(managerId),
              relatedRelations: { createdCorrespondences: true },
            },
            senderUnit: {
              _ids: new ObjectId(senderUnitId),
              relatedRelations: { sentCorrespondences: true },
            },
          },
        });

        assert(correspondenceDoc);

        const fakeProvider: CorrespondenceAIProvider = {
          classify: () => {
            throw new Error("not used");
          },
          summarize: () => {
            throw new Error("not used");
          },
          suggestRouting: () =>
            Promise.resolve([
              { unitId: warehouseUnitId, score: 999, reason: "ai override" },
              { unitId: inactiveUnitId, score: 500, reason: "inactive" },
              { unitId: foreignUnitId, score: 500, reason: "foreign" },
            ]),
          draftReply: () => {
            throw new Error("not used");
          },
        };

        setCorrespondenceAIProviderForTest(fakeProvider);

        try {
          const suggestions = await suggestRouting({
            correspondence: correspondenceDoc,
            organizationId,
            activeRole: {
              roleId: crypto.randomUUID(),
              name: "Manager" as const,
            },
            user: { _id: managerId, isGhost: false },
          });

          assertEquals(suggestions.length, 1);
          assertEquals(suggestions[0].unitId, warehouseUnitId);
          assertEquals(suggestions[0].score, 999);
          assertEquals(suggestions[0].reason, "ai override");
          assert(
            !suggestions.some((suggestion) =>
              suggestion.unitId === financeUnitId ||
              suggestion.unitId === inactiveUnitId ||
              suggestion.unitId === foreignUnitId
            ),
          );
        } finally {
          setCorrespondenceAIProviderForTest(null);
        }
      },
    );
  } finally {
    await dropTestDatabase();
  }
});
