import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceUser,
  getCorrespondenceStats,
} from "../service.ts";

export const getStatsFn: ActFn = async (body) => {
  const {
    set: { organizationId, fromDate, toDate },
  } = body.details;
  const { activeRole, user } = await getAuth();
  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await getCorrespondenceStats(actor, {
    organizationId: String(organizationId),
    fromDate: fromDate as Date | undefined,
    toDate: toDate as Date | undefined,
  });
};
