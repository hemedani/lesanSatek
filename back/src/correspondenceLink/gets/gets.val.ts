import { enums, object, objectIdValidation, optional, string } from "lesan";
import { activeRoleMixin, pagination } from "@lib";
import { link_entity_type_array, link_relation_array } from "@model";
import { selectStruct } from "../../../mod.ts";

export const getsValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      ...pagination,
      correspondenceId: optional(objectIdValidation),
      entityType: optional(enums(link_entity_type_array)),
      entityId: optional(string()),
      relation: optional(enums(link_relation_array)),
    }),
    get: selectStruct("correspondenceLink", 2),
  });
