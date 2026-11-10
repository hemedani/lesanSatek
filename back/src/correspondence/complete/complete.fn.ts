import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  completeCorrespondence,
  type CompleteCorrespondenceInput,
  type CorrespondenceActor,
  type CorrespondenceUser,
} from "../service.ts";

export const completeFn: ActFn = async (body) => {
  const { set, get } = body.details;
  const { activeRole, user } = await getAuth();
  const { activeRoleId: _activeRoleId, _id, comment } = set as Record<
    string,
    unknown
  >;

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await completeCorrespondence(actor, {
    _id: String(_id),
    comment: comment as string | undefined,
    get,
  } as CompleteCorrespondenceInput);
};
