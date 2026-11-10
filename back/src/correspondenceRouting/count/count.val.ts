import {
  array,
  boolean,
  enums,
  object,
  objectIdValidation,
  optional,
} from "lesan";
import { activeRoleMixin } from "@lib";
import { routing_action_array, routing_status_array } from "@model";

export const countValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      correspondenceId: optional(objectIdValidation),
      toUserId: optional(objectIdValidation),
      toUnitId: optional(objectIdValidation),
      fromUserId: optional(objectIdValidation),
      status: optional(array(enums(routing_status_array))),
      action: optional(enums(routing_action_array)),
      isBlocking: optional(boolean()),
    }),
  });
