import { enums, object, objectIdValidation, optional, string } from "lesan";
import { activeRoleMixin } from "@lib";
import { link_entity_type_array, link_relation_array } from "@model";

export const countValidator = () =>
  object({
    set: object({
      ...activeRoleMixin,
      correspondenceId: optional(objectIdValidation),
      entityType: optional(enums(link_entity_type_array)),
      entityId: optional(string()),
      relation: optional(enums(link_relation_array)),
    }),
  });
