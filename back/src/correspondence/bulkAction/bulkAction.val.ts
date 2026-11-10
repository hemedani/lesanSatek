import {
  array,
  enums,
  object,
  objectIdValidation,
  optional,
  string,
} from "lesan";
import { activeRoleMixin } from "@lib";

const bulk_action_array = ["archive", "cancel", "assign", "read"] as const;

export const bulkActionValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      _ids: array(objectIdValidation),
      action: enums(bulk_action_array),
      payload: optional(object({
        ownerUnitId: optional(objectIdValidation),
        assignedToId: optional(objectIdValidation),
        reason: optional(string()),
        note: optional(string()),
        comment: optional(string()),
      })),
    }),
  });
