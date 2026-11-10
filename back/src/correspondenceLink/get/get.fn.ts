import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceUser,
  getCorrespondenceLink,
} from "../../correspondence/service.ts";

export const getFn: ActFn = async (body) => {
  const { set: { _id }, get } = body.details;
  const { activeRole, user } = await getAuth();

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  const doc = await getCorrespondenceLink(actor, {
    _id: String(_id),
    get,
  });

  return [doc];
};
