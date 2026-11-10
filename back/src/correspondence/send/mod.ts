import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { sendFn } from "./send.fn.ts";
import { sendValidator } from "./send.val.ts";

export const sendSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondence",
    fn: sendFn,
    actName: "send",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead"] },
        { roles: ["Employee"] },
      ]),
    ],
    validator: sendValidator(),
  });
