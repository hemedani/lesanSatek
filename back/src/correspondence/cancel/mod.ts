import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { cancelFn } from "./cancel.fn.ts";
import { cancelValidator } from "./cancel.val.ts";

export const cancelSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondence",
    fn: cancelFn,
    actName: "cancel",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead"] },
        { roles: ["Employee"] },
      ]),
    ],
    validator: cancelValidator(),
  });
