import { enums, object, objectIdValidation, optional, string } from "lesan";
import { activeRoleMixin } from "@lib";
import { link_entity_type_array, link_relation_array } from "@model";
import { selectStruct } from "../../../mod.ts";

export const addValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      correspondenceId: objectIdValidation,
      entityType: enums(link_entity_type_array),
      entityId: string(),
      relation: optional(enums(link_relation_array)),
      note: optional(string()),
    }),
    get: selectStruct("correspondenceLink", 2),
  });
