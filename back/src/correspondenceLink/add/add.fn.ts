import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  addCorrespondenceLink,
  type CorrespondenceActor,
  type CorrespondenceUser,
} from "../../correspondence/service.ts";

export const addFn: ActFn = async (body) => {
  const {
    set: { correspondenceId, entityType, entityId, relation, note },
    get,
  } = body.details;
  const { activeRole, user } = await getAuth();

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await addCorrespondenceLink(actor, {
    correspondenceId: String(correspondenceId),
    entityType: String(entityType),
    entityId: String(entityId),
    relation: relation as string | undefined,
    note: note as string | undefined,
    get,
  });
};
