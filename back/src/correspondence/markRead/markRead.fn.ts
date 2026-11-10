import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceUser,
  markCorrespondenceRead,
} from "../service.ts";

export const markReadFn: ActFn = async (body) => {
  const {
    set: { _id },
    get,
  } = body.details;
  const { activeRole, user } = await getAuth();

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await markCorrespondenceRead(actor, {
    _id: String(_id),
    get,
  });
};
