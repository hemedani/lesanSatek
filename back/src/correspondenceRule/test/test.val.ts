import { boolean, object, objectIdValidation, optional, string } from "lesan";
import { activeRoleMixin } from "@lib";

export const testValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      _id: objectIdValidation,
      context: optional(object({})),
    }),
    get: object({
      matched: optional(boolean()),
      ruleId: optional(string()),
    }),
  });
