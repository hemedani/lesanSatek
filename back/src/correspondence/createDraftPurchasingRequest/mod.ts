import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { createDraftPurchasingRequestFn } from "./createDraftPurchasingRequest.fn.ts";
import { createDraftPurchasingRequestValidator } from "./createDraftPurchasingRequest.val.ts";

export const createDraftPurchasingRequestSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondence",
    fn: createDraftPurchasingRequestFn,
    actName: "createDraftPurchasingRequest",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead", "Employee"] },
      ]),
    ],
    validator: createDraftPurchasingRequestValidator(),
  });
