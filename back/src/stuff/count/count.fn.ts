import type { ActFn, Document } from "lesan";
import { ObjectId } from "lesan";
import { coreApp, stuff } from "../../../mod.ts";
import { throwError } from "../../../utils/throwError.ts";
import type { MyContext } from "@lib";

export const countFn: ActFn = async (body) => {
  const {
    set: { name, search, storeId, activeRoleId },
  } = body.details;

  const { user }: MyContext = coreApp.contextFns.getContextModel() as MyContext;

  const activeRole = (user.roles || []).find(
    (r: { roleId: string }) => r.roleId === activeRoleId,
  ) as { name: string; scopeType?: string; scopeId?: string } | undefined;

  const filters: Document = {};

  // The count must see exactly the rows the list sees, otherwise a store head's
  // dashboard reports the whole catalogue instead of their own store.
  if (activeRole?.name === "StoreHead") {
    if (activeRole.scopeType !== "store" || !activeRole.scopeId) {
      throwError("You cant do this");
      return { qty: 0 };
    }
    filters["store._id"] = new ObjectId(activeRole.scopeId);
  } else if (storeId) {
    filters["store._id"] = new ObjectId(storeId);
  }

  // `stuff` has no `name` field — a Stuff is identified by the `ware` it embeds —
  // so the old filter matched nothing.
  if (name) {
    filters["ware.name"] = { $regex: new RegExp(name, "i") };
  }

  if (search) {
    filters.$text = { $search: search };
  }

  const foundedItemsLength = await stuff.countDocument({
    filter: filters,
  });

  return { qty: foundedItemsLength };
};
