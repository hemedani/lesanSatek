import {
  boolean,
  coerce,
  date,
  enums,
  number,
  object,
  objectIdValidation,
  optional,
  string,
} from "lesan";
import { activeRoleMixin } from "@lib";
import { routing_action_array, routing_status_array } from "@model";
import { selectStruct } from "../../../mod.ts";

export const updateValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      _id: objectIdValidation,
      action: optional(enums(routing_action_array)),
      status: optional(enums(routing_status_array)),
      sequence: optional(number()),
      instruction: optional(string()),
      dueDate: optional(coerce(date(), string(), (value) => new Date(value))),
      isUrgent: optional(boolean()),
      isBlocking: optional(boolean()),
      comment: optional(string()),
      metadata: optional(object({})),
    }),
    get: selectStruct("correspondenceRouting", 2),
  });
