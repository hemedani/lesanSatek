import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceUser,
  suggestCorrespondenceRouting,
} from "../service.ts";

export const suggestRoutingFn: ActFn = async (body) => {
  const { set: { _id, limit } } = body.details;
  const { activeRole, user } = await getAuth();

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await suggestCorrespondenceRouting(actor, {
    _id: String(_id),
    limit: limit as number | undefined,
  });
};
