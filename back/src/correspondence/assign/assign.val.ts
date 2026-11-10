import { object, objectIdValidation, optional, string } from "lesan";
import { activeRoleMixin } from "@lib";
import { selectStruct } from "../../../mod.ts";

export const assignValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      _id: objectIdValidation,
      ownerUnitId: optional(objectIdValidation),
      assignedToId: optional(objectIdValidation),
      comment: optional(string()),
    }),
    get: selectStruct("correspondence", 2),
  });
