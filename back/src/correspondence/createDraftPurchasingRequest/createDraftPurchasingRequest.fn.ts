import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  type CorrespondenceActor,
  type CorrespondenceUser,
  createDraftPurchasingRequestFromCorrespondence,
} from "../service.ts";

export const createDraftPurchasingRequestFn: ActFn = async (body) => {
  const {
    set: { _id, wareModelId, quantity, requestingUnitId },
    get,
  } = body.details;
  const { activeRole, user } = await getAuth();

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await createDraftPurchasingRequestFromCorrespondence(actor, {
    _id: String(_id),
    wareModelId: wareModelId ? String(wareModelId) : undefined,
    quantity: quantity as number | undefined,
    requestingUnitId: requestingUnitId ? String(requestingUnitId) : undefined,
    get,
  });
};
