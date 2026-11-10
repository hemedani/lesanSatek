import {
  array,
  boolean,
  enums,
  object,
  objectIdValidation,
  optional,
} from "lesan";
import { activeRoleMixin, pagination } from "@lib";
import { routing_action_array, routing_status_array } from "@model";
import { selectStruct } from "../../../mod.ts";

export const getsValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      ...pagination,
      correspondenceId: optional(objectIdValidation),
      toUserId: optional(objectIdValidation),
      toUnitId: optional(objectIdValidation),
      fromUserId: optional(objectIdValidation),
      status: optional(array(enums(routing_status_array))),
      action: optional(enums(routing_action_array)),
      isBlocking: optional(boolean()),
    }),
    get: selectStruct("correspondenceRouting", 2),
  });
