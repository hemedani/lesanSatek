/**
 * Correspondence state machine.
 *
 * Owns the single transition table for the correspondence lifecycle. Actions
 * and services must call `assertCorrespondenceTransition(from, to)` before
 * writing `status`.
 *
 * Direction-specific rules are layered on top of the table:
 *  - `outgoing` may enter `Sent` only from `Approved`.
 *  - `internal` never enters `Sent`.
 *  - `Archived` is terminal.
 *  - `Cancelled` may only move to `Archived`.
 */
import type { correspondence_direction_array } from "../models/correspondenceConstants.ts";
import type { correspondence_status_array } from "../models/correspondenceConstants.ts";
import { throwError } from "./throwError.ts";

export type CorrespondenceStatus = typeof correspondence_status_array[number];
export type CorrespondenceDirection =
  typeof correspondence_direction_array[number];

const transitionTable: Record<
  CorrespondenceStatus,
  readonly CorrespondenceStatus[]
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

export const canTransition = (
  from: CorrespondenceStatus,
  to: CorrespondenceStatus,
  direction?: CorrespondenceDirection,
): boolean => {
  if (from === "Archived") return false;
  if (from === "Cancelled" && to !== "Archived") return false;
  if (to === "Sent") {
    if (direction === "internal") return false;
    if (direction === "outgoing" && from !== "Approved") return false;
  }

  return transitionTable[from]?.includes(to) ?? false;
};

export const assertCorrespondenceTransition = (
  from: CorrespondenceStatus,
  to: CorrespondenceStatus,
  direction?: CorrespondenceDirection,
): void => {
  if (!canTransition(from, to, direction)) {
    throwError(
      `Illegal correspondence transition: ${from} -> ${to}${
        direction ? ` (${direction})` : ""
      }`,
    );
  }
};
