import { boolean, object, objectIdValidation, optional } from "lesan";
import { activeRoleMixin } from "@lib";

export const classifyValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      _id: objectIdValidation,
      force: optional(boolean()),
    }),
  });
