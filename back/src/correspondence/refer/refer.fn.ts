import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceUser,
  referCorrespondence,
  type ReferCorrespondenceInput,
  type RoutingTargetInput,
} from "../service.ts";

export const referFn: ActFn = async (body) => {
  const { set, get } = body.details;
  const { activeRole, user } = await getAuth();
  const { activeRoleId: _activeRoleId, _id, routings, comment } = set as Record<
    string,
    unknown
  >;

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await referCorrespondence(actor, {
    _id: String(_id),
    routings: (routings as RoutingTargetInput[]) ?? [],
    comment: comment as string | undefined,
    get,
  } as ReferCorrespondenceInput);
};
