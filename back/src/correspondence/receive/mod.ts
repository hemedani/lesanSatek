import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { receiveFn } from "./receive.fn.ts";
import { receiveValidator } from "./receive.val.ts";

export const receiveSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondence",
    fn: receiveFn,
    actName: "receive",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead"] },
        { roles: ["Employee"] },
      ]),
    ],
    validator: receiveValidator(),
  });
