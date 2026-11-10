import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  classifyCorrespondence,
  type CorrespondenceActor,
  type CorrespondenceUser,
} from "../service.ts";

export const classifyFn: ActFn = async (body) => {
  const { set: { _id, force } } = body.details;
  const { activeRole, user } = await getAuth();

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await classifyCorrespondence(actor, {
    _id: String(_id),
    force: force as boolean | undefined,
  });
};
