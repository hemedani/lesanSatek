import {
  array,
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

const routingTargetValidator = object({
  toUnitId: objectIdValidation,
  toUserId: optional(objectIdValidation),
  action: optional(enums(routing_action_array)),
  instruction: optional(string()),
  dueDate: optional(coerce(date(), string(), (value) => new Date(value))),
  isUrgent: optional(boolean()),
  isBlocking: optional(boolean()),
  isCc: optional(boolean()),
  parentRoutingId: optional(objectIdValidation),
});

export const referValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      _id: objectIdValidation,
      routings: array(routingTargetValidator),
      comment: optional(string()),
    }),
    get: selectStruct("correspondence", 2),
  });
