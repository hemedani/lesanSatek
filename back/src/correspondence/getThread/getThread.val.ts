import { object, objectIdValidation, optional, string } from "lesan";
import { activeRoleMixin } from "@lib";
import { selectStruct } from "../../../mod.ts";

export const getThreadValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      _id: optional(objectIdValidation),
      threadKey: optional(string()),
    }),
    get: selectStruct("correspondence", 2),
  });
