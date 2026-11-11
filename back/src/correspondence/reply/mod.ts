import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { replyFn } from "./reply.fn.ts";
import { replyValidator } from "./reply.val.ts";

export const replySetup = () =>
  coreApp.acts.setAct({
    schema: "correspondence",
    fn: replyFn,
    actName: "reply",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead", "UnitHead", "Employee", "Ordinary"] },
      ]),
    ],
    validator: replyValidator(),
  });
