import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  addRouting,
  type CorrespondenceActor,
  type CorrespondenceUser,
  type RoutingTargetInput,
} from "../../correspondence/service.ts";

export const addFn: ActFn = async (body) => {
  const { set, get } = body.details;
  const { activeRole, user } = await getAuth();
  const {
    activeRoleId: _activeRoleId,
    correspondenceId,
    comment,
    ...routing
  } = set as Record<string, unknown>;

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await addRouting(actor, {
    _id: String(correspondenceId),
    routing: routing as unknown as RoutingTargetInput,
    comment: comment as string | undefined,
    get,
  });
};
