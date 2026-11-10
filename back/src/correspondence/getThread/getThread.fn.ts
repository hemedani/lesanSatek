import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceUser,
  getCorrespondenceThread,
} from "../service.ts";

export const getThreadFn: ActFn = async (body) => {
  const {
    set: { _id, threadKey },
    get,
  } = body.details;
  const { activeRole, user } = await getAuth();
  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await getCorrespondenceThread(actor, {
    _id: _id ? String(_id) : undefined,
    threadKey: threadKey as string | undefined,
    get,
  });
};
