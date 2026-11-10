import { enums, object, objectIdValidation, optional, string } from "lesan";
import { activeRoleMixin } from "@lib";
import { selectStruct } from "../../../mod.ts";

export const decideValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      _id: objectIdValidation,
      decision: enums(["approve", "reject"]),
      comment: optional(string()),
    }),
    get: selectStruct("correspondenceRouting", 2),
  });
