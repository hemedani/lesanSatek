import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceUser,
  decideRouting,
  type DecideRoutingInput,
} from "../../correspondence/service.ts";

export const decideFn: ActFn = async (body) => {
  const { set, get } = body.details;
  const { activeRole, user } = await getAuth();
  const { activeRoleId: _activeRoleId, _id, decision, comment } = set as Record<
    string,
    unknown
  >;

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await decideRouting(actor, {
    _id: String(_id),
    decision: decision as DecideRoutingInput["decision"],
    comment: comment as string | undefined,
    get,
  });
};
