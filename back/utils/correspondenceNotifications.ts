/**
 * Correspondence notification helpers.
 *
 * Task 10 implements persistence and dispatch. Until then these helpers are
 * typed no-ops so lifecycle/action code can call them without branching. All
 * helpers intentionally perform no database writes.
 */

export type CorrespondenceNotificationChannel = "in_app" | "email" | "sms";

export type CreateCorrespondenceNotificationInput = {
  userIds?: string[];
  unitIds?: string[];
  correspondenceId?: string;
  routingId?: string;
  title: string;
  body: string;
  channel?: CorrespondenceNotificationChannel;
  dedupeKey?: string;
  payload?: Record<string, unknown>;
};

export const createCorrespondenceNotification = async (
  _input: CreateCorrespondenceNotificationInput,
): Promise<void> => {};

export const notifyRoutingCreated = async (
  _routingId: string,
): Promise<void> => {};

export const notifySignatureRequested = async (
  _signatureId: string,
): Promise<void> => {};

export const notifyStatusChanged = async (
  _correspondenceId: string,
  _previousStatus: string,
  _nextStatus: string,
): Promise<void> => {};

export const notifyOverdue = async (
  _routingId: string,
  _now?: Date,
): Promise<void> => {};

export const dispatchNotification = async (
  _notificationId: string,
): Promise<void> => {};
