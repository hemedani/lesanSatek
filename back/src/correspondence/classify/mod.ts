import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { classifyFn } from "./classify.fn.ts";
import { classifyValidator } from "./classify.val.ts";

export const classifySetup = () =>
  coreApp.acts.setAct({
    schema: "correspondence",
    fn: classifyFn,
    actName: "classify",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead", "Employee"] },
      ]),
    ],
    validator: classifyValidator(),
  });
