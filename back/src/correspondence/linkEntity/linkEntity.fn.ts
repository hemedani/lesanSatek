import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceUser,
  linkEntity,
} from "../service.ts";

export const linkEntityFn: ActFn = async (body) => {
  const {
    set: { _id, entityType, entityId, relation, note },
    get,
  } = body.details;
  const { activeRole, user } = await getAuth();

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await linkEntity(actor, {
    _id: String(_id),
    entityType: String(entityType),
    entityId: String(entityId),
    relation: relation as string | undefined,
    note: note as string | undefined,
    get,
  });
};
