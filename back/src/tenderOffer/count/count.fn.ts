import { type ActFn, type Document, ObjectId } from "lesan";
import { tenderOffer } from "../../../mod.ts";
import { getAuth } from "../../../utils/grantAccess.ts";
import { throwError } from "../../../utils/throwError.ts";
import { tenderOfferReadMatch } from "../readScope.ts";

/**
 * Counts tender offers with the same read scope as `tenderOffer.gets`.
 *
 * The vendor dashboard used to render «پیشنهادهای من» from `gets(limit: 1)`
 * and `body.length`, so the KPI could never exceed ۱ no matter how many offers
 * the store had. A count act keeps the card and the list in agreement.
 */
export const countFn: ActFn = async (body) => {
  const {
    set: { status, tenderId, storeId },
  } = body.details;

  const { user, activeRole } = await getAuth();

  const filters: Document = {};

  if (status) filters.status = status;
  if (tenderId) filters["tender._id"] = new ObjectId(String(tenderId));

  if (storeId) {
    if (
      activeRole.name === "StoreHead" &&
      String(storeId) !== String(activeRole.scopeId)
    ) {
      throwError("You cant do this");
      return { qty: 0 };
    }
    filters["store._id"] = new ObjectId(String(storeId));
  }

  const readMatch = tenderOfferReadMatch(activeRole, user);
  const filter =
    readMatch && Object.keys(readMatch).length > 0
      ? { $and: [filters, readMatch] }
      : filters;

  const qty = await tenderOffer.countDocument({ filter });

  return { qty };
};
