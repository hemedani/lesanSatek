import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceUser,
  getLinkedContext,
} from "../service.ts";

export const getLinkedContextFn: ActFn = async (body) => {
  const { set: { _id } } = body.details;
  const { activeRole, user } = await getAuth();

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await getLinkedContext(actor, { _id: String(_id) });
};
