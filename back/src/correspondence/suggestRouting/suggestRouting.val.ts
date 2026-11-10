import { number, object, objectIdValidation, optional } from "lesan";
import { activeRoleMixin } from "@lib";

export const suggestRoutingValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      _id: objectIdValidation,
      limit: optional(number()),
    }),
  });
