import { assert, assertEquals } from "@std/assert";
import { MongoClient, ObjectId } from "lesan";

const RUN_ID = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const DB_NAME = `lesanSatek_test_correspondence_numbering_${RUN_ID}`;
const MONGO_URI = Deno.env.get("MONGO_URI") || "mongodb://127.0.0.1:27017/";

Deno.env.set("MONGO_DB", DB_NAME);
Deno.env.set("APP_PORT", "0");
Deno.env.set("ENV", "test");

const { coreApp } = await import("../../mod.ts") as unknown as {
  coreApp: {
    odm: {
      getCollection: (name: string) => {
        findOne: (filter: Record<string, unknown>) => Promise<
          Record<string, unknown> | null
        >;
        countDocuments: (
          filter: Record<string, unknown>,
        ) => Promise<number>;
        insertOne: (doc: Record<string, unknown>) => Promise<unknown>;
      };
    };
  };
};
const { createCorrespondenceIndexes } = await import("../../models/mod.ts");
const {
  directionPrefix,
  formatCorrespondenceNumber,
  nextCorrespondenceNumber,
} = await import("../../utils/correspondenceNumbering.ts");

const sequenceCollection = coreApp.odm.getCollection("correspondenceSequence");
const correspondenceCollection = coreApp.odm.getCollection("correspondence");

const dropTestDatabase = async (): Promise<void> => {
  const client = new MongoClient(MONGO_URI);
  await client.connect();
  await client.db(DB_NAME).dropDatabase();
  await client.close();
};

const sequenceDocFor = async (organizationId: ObjectId) =>
  await sequenceCollection.findOne({ "organization._id": organizationId });

Deno.test("correspondence numbering (integration)", async (t) => {
  await createCorrespondenceIndexes();

  try {
    await t.step("exposes the direction prefixes", () => {
      assertEquals(directionPrefix.incoming, "IN");
      assertEquals(directionPrefix.outgoing, "OUT");
      assertEquals(directionPrefix.internal, "INT");
    });

    await t.step("formats numbers with default and custom padding", () => {
      assertEquals(
        formatCorrespondenceNumber({ prefix: "IN", year: 2026, sequence: 1 }),
        "IN-2026-000001",
      );
      assertEquals(
        formatCorrespondenceNumber({
          prefix: "OUT",
          year: 2026,
          sequence: 123456,
        }),
        "OUT-2026-123456",
      );
      assertEquals(
        formatCorrespondenceNumber({
          prefix: "INT",
          year: 2026,
          sequence: 1,
          padding: 4,
        }),
        "INT-2026-0001",
      );
      assertEquals(
        formatCorrespondenceNumber({
          prefix: "IN",
          year: 2026,
          sequence: 1234,
          padding: 3,
        }),
        "IN-2026-1234",
      );
    });

    await t.step(
      "allocates sequential numbers and stores the sequence",
      async () => {
        const organizationId = new ObjectId();
        const date = new Date(2024, 5, 15);

        const first = await nextCorrespondenceNumber({
          organizationId: organizationId.toHexString(),
          direction: "incoming",
          date,
        });
        const second = await nextCorrespondenceNumber({
          organizationId: organizationId.toHexString(),
          direction: "incoming",
          date,
        });

        assertEquals(first.number, "IN-2024-000001");
        assertEquals(first.key, "IN-2024");
        assertEquals(first.sequence, 1);
        assertEquals(first.prefix, "IN");
        assertEquals(first.year, 2024);

        assertEquals(second.number, "IN-2024-000002");
        assertEquals(second.sequence, 2);

        const stored = await sequenceDocFor(organizationId);
        assertEquals(stored?.key, "IN-2024");
        assertEquals(stored?.current, 2);
        assertEquals(stored?.prefix, "IN");
        assertEquals(stored?.year, 2024);
        assertEquals(stored?.padding, 6);
      },
    );

    await t.step("isolates sequences per organization", async () => {
      const organizationA = new ObjectId();
      const organizationB = new ObjectId();
      const date = new Date(2024, 7, 10);

      const a1 = await nextCorrespondenceNumber({
        organizationId: organizationA.toHexString(),
        direction: "incoming",
        date,
      });
      const b1 = await nextCorrespondenceNumber({
        organizationId: organizationB.toHexString(),
        direction: "incoming",
        date,
      });
      const a2 = await nextCorrespondenceNumber({
        organizationId: organizationA.toHexString(),
        direction: "incoming",
        date,
      });

      assertEquals(a1.sequence, 1);
      assertEquals(b1.sequence, 1);
      assertEquals(a2.sequence, 2);
      assertEquals(a1.number, b1.number);
    });

    await t.step("isolates sequences per year and direction", async () => {
      const organizationId = new ObjectId();

      const year2024 = await nextCorrespondenceNumber({
        organizationId: organizationId.toHexString(),
        direction: "incoming",
        date: new Date(2024, 2, 3),
      });
      const year2025 = await nextCorrespondenceNumber({
        organizationId: organizationId.toHexString(),
        direction: "incoming",
        date: new Date(2025, 2, 3),
      });
      const year2024Again = await nextCorrespondenceNumber({
        organizationId: organizationId.toHexString(),
        direction: "incoming",
        date: new Date(2024, 8, 20),
      });
      const outgoing2024 = await nextCorrespondenceNumber({
        organizationId: organizationId.toHexString(),
        direction: "outgoing",
        date: new Date(2024, 2, 3),
      });

      assertEquals(year2024.number, "IN-2024-000001");
      assertEquals(year2025.number, "IN-2025-000001");
      assertEquals(year2024Again.number, "IN-2024-000002");
      assertEquals(outgoing2024.number, "OUT-2024-000001");
    });

    await t.step(
      "allocates 50 concurrent unique sequential numbers",
      async () => {
        const organizationId = new ObjectId();
        const date = new Date(2026, 5, 15);

        const results = await Promise.all(
          Array.from({ length: 50 }, () =>
            nextCorrespondenceNumber({
              organizationId: organizationId.toHexString(),
              direction: "outgoing",
              date,
            })),
        );

        const numbers = results.map((result) => result.number);
        const sequences = results.map((result) => result.sequence).sort(
          (left, right) => left - right,
        );

        assertEquals(new Set(numbers).size, 50);
        assertEquals(
          sequences,
          Array.from({ length: 50 }, (_, index) => index + 1),
        );

        for (const result of results) {
          assertEquals(result.key, "OUT-2026");
          assertEquals(result.prefix, "OUT");
          assertEquals(result.year, 2026);
          assert(
            result.number.startsWith("OUT-2026-"),
            `unexpected number ${result.number}`,
          );
        }

        const stored = await sequenceDocFor(organizationId);
        assertEquals(stored?.current, 50);
      },
    );

    await t.step("manual numbers do not consume a sequence", async () => {
      const organizationId = new ObjectId();

      assertEquals(
        await sequenceCollection.countDocuments({
          "organization._id": organizationId,
        }),
        0,
      );

      await correspondenceCollection.insertOne({
        organization: { _id: organizationId },
        number: "MANUAL-0001",
        direction: "incoming",
        status: "Draft",
        subject: "Manual number",
      });

      assertEquals(
        await sequenceCollection.countDocuments({
          "organization._id": organizationId,
        }),
        0,
      );

      const allocated = await nextCorrespondenceNumber({
        organizationId: organizationId.toHexString(),
        direction: "incoming",
        date: new Date(2024, 0, 5),
      });

      assertEquals(allocated.sequence, 1);
      assertEquals(
        await sequenceCollection.countDocuments({
          "organization._id": organizationId,
        }),
        1,
      );

      await correspondenceCollection.insertOne({
        organization: { _id: organizationId },
        number: "MANUAL-0002",
        direction: "incoming",
        status: "Draft",
        subject: "Another manual number",
      });

      const stored = await sequenceDocFor(organizationId);
      assertEquals(stored?.current, 1);
    });
  } finally {
    await dropTestDatabase();
  }
});
