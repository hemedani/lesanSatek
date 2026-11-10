import {
  array,
  coerce,
  date,
  enums,
  object,
  objectIdValidation,
  optional,
  string,
} from "lesan";
import { activeRoleMixin } from "@lib";
import {
  correspondence_confidentiality_array,
  correspondence_priority_array,
  correspondence_type_array,
  party_kind_array,
  recipient_kind_array,
} from "@model";
import { selectStruct } from "../../../mod.ts";

const externalPartySchema = object({
  name: optional(string()),
  organizationName: optional(string()),
  address: optional(string()),
  phone: optional(string()),
  email: optional(string()),
  referenceNumber: optional(string()),
});

const senderSchema = object({
  kind: optional(enums(party_kind_array)),
  unitId: optional(string()),
  userId: optional(string()),
  external: optional(externalPartySchema),
});

const recipientSchema = object({
  kind: optional(enums(recipient_kind_array)),
  unitId: optional(string()),
  userId: optional(string()),
  external: optional(
    object({
      name: optional(string()),
      organizationName: optional(string()),
      address: optional(string()),
      phone: optional(string()),
      email: optional(string()),
    }),
  ),
  readAt: optional(coerce(date(), string(), (value) => new Date(value))),
});

export const updateValidator = () => {
  return object({
    set: object({
      ...activeRoleMixin,
      _id: objectIdValidation,
      type: optional(enums(correspondence_type_array)),
      priority: optional(enums(correspondence_priority_array)),
      confidentiality: optional(enums(correspondence_confidentiality_array)),
      subject: optional(string()),
      summary: optional(string()),
      content: optional(string()),
      language: optional(string()),
      keywords: optional(array(string())),
      sender: optional(senderSchema),
      recipients: optional(array(recipientSchema)),
      referenceNumber: optional(string()),
      dueDate: optional(coerce(date(), string(), (value) => new Date(value))),
      threadKey: optional(string()),
    }),
    get: selectStruct("correspondence", 2),
  });
};
