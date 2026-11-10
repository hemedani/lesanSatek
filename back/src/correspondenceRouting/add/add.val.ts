import {
  boolean,
  coerce,
  date,
  enums,
  object,
  objectIdValidation,
  optional,
  string,
} from "lesan";
import { activeRoleMixin } from "@lib";
import { routing_action_array } from "@model";
import { selectStruct } from "../../../mod.ts";

export const addValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      correspondenceId: objectIdValidation,
      toUnitId: objectIdValidation,
      toUserId: optional(objectIdValidation),
      action: optional(enums(routing_action_array)),
      instruction: optional(string()),
      dueDate: optional(coerce(date(), string(), (value) => new Date(value))),
      isUrgent: optional(boolean()),
      isBlocking: optional(boolean()),
      isCc: optional(boolean()),
      parentRoutingId: optional(objectIdValidation),
      comment: optional(string()),
    }),
    get: selectStruct("correspondenceRouting", 2),
  });
