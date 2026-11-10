import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceUser,
  receiveCorrespondence,
  type ReceiveCorrespondenceInput,
} from "../service.ts";

export const receiveFn: ActFn = async (body) => {
  const { set, get } = body.details;
  const { activeRole, user } = await getAuth();
  const { activeRoleId: _activeRoleId, _id, note } = set as Record<
    string,
    unknown
  >;

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await receiveCorrespondence(actor, {
    _id: String(_id),
    note: note as string | undefined,
    get,
  } as ReceiveCorrespondenceInput);
};
