import { assert, assertEquals, assertThrows } from "@std/assert";
import {
  assertCorrespondenceTransition,
  canTransition,
  type CorrespondenceDirection,
  type CorrespondenceStatus,
} from "../../utils/correspondenceState.ts";

const allowedTransitions: Record<
  CorrespondenceStatus,
  CorrespondenceStatus[]
> = {
  Draft: ["Registered", "Cancelled"],
  Registered: [
    "InProgress",
    "PendingSignature",
    "Sent",
    "Received",
    "Cancelled",
    "Archived",
  ],
  InProgress: [
    "PendingSignature",
    "Approved",
    "Sent",
    "Received",
    "Replied",
    "Completed",
    "Rejected",
    "Cancelled",
  ],
  PendingSignature: ["Approved", "Rejected", "Cancelled"],
  Approved: ["Sent", "Completed", "Cancelled"],
  Sent: ["Replied", "Completed", "Archived"],
  Received: ["InProgress", "Replied", "Completed", "Archived"],
  Replied: ["Completed", "Archived"],
  Completed: ["Archived"],
  Rejected: ["Archived", "Cancelled"],
  Archived: [],
  Cancelled: ["Archived"],
};

const allStatuses = Object.keys(allowedTransitions) as CorrespondenceStatus[];

Deno.test("allows every transition declared in the state table", () => {
  for (const from of allStatuses) {
    for (const to of allowedTransitions[from]) {
      assert(
        canTransition(from, to),
        `expected ${from} -> ${to} to be allowed`,
      );
    }
  }
});

Deno.test("rejects transitions that are not declared in the state table", () => {
  const illegal: [CorrespondenceStatus, CorrespondenceStatus][] = [
    ["Draft", "InProgress"],
    ["Draft", "Archived"],
    ["Registered", "Approved"],
    ["PendingSignature", "Sent"],
    ["Completed", "Cancelled"],
    ["Rejected", "Completed"],
    ["Cancelled", "Registered"],
    ["Archived", "Draft"],
  ];

  for (const [from, to] of illegal) {
    assertEquals(
      canTransition(from, to),
      false,
      `expected ${from} -> ${to} to be rejected`,
    );
  }
});

Deno.test("assertCorrespondenceTransition throws only on illegal transitions", () => {
  assertCorrespondenceTransition("Draft", "Registered");
  assertCorrespondenceTransition("InProgress", "Approved");

  assertThrows(
    () => assertCorrespondenceTransition("Draft", "Sent"),
    Error,
    "Draft -> Sent",
  );
  assertThrows(
    () => assertCorrespondenceTransition("Archived", "Draft"),
    Error,
    "Archived -> Draft",
  );
});

Deno.test("outgoing may enter Sent only from Approved", () => {
  assertEquals(canTransition("Approved", "Sent", "outgoing"), true);
  assertEquals(canTransition("Registered", "Sent", "outgoing"), false);
  assertEquals(canTransition("InProgress", "Sent", "outgoing"), false);
  assertEquals(canTransition("Received", "Sent", "outgoing"), false);

  assertThrows(
    () => assertCorrespondenceTransition("Registered", "Sent", "outgoing"),
    Error,
    "Registered -> Sent",
  );
});

Deno.test("internal never enters Sent", () => {
  const directions: CorrespondenceDirection[] = ["internal"];
  const sources: CorrespondenceStatus[] = [
    "Draft",
    "Registered",
    "InProgress",
    "PendingSignature",
    "Approved",
    "Received",
    "Replied",
    "Completed",
  ];

  for (const direction of directions) {
    for (const from of sources) {
      assertEquals(
        canTransition(from, "Sent", direction),
        false,
        `internal ${from} -> Sent must be rejected`,
      );
    }
  }

  assertEquals(canTransition("Registered", "InProgress", "internal"), true);
  assertEquals(canTransition("InProgress", "Completed", "internal"), true);
});

Deno.test("Archived is terminal", () => {
  for (const to of allStatuses) {
    assertEquals(
      canTransition("Archived", to),
      false,
      `Archived -> ${to} must be rejected`,
    );
  }
});

Deno.test("Cancelled may only move to Archived", () => {
  assertEquals(canTransition("Cancelled", "Archived"), true);

  for (const to of allStatuses) {
    if (to === "Archived") continue;
    assertEquals(
      canTransition("Cancelled", to),
      false,
      `Cancelled -> ${to} must be rejected`,
    );
  }
});
