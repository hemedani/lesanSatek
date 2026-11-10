import { grantAccess, setTokens, setUser } from "@lib";
import { coreApp } from "../../../mod.ts";
import { testFn } from "./test.fn.ts";
import { testValidator } from "./test.val.ts";

export const testSetup = () =>
  coreApp.acts.setAct({
    schema: "correspondenceRule",
    fn: testFn,
    actName: "test",
    preAct: [
      setTokens,
      setUser,
      grantAccess([
        { roles: ["Manager", "Admin"] },
        { roles: ["OrgHead"] },
      ]),
    ],
    validator: testValidator(),
  });
