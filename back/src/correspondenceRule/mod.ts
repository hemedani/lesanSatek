import { addSetup } from "./add/mod.ts";
import { getSetup } from "./get/mod.ts";
import { getsSetup } from "./gets/mod.ts";
import { countSetup } from "./count/mod.ts";
import { updateSetup } from "./update/mod.ts";
import { removeSetup } from "./remove/mod.ts";
import { testSetup } from "./test/mod.ts";
import { activateSetup } from "./activate/mod.ts";

export const correspondenceRuleSetup = () => {
  addSetup();
  getSetup();
  getsSetup();
  countSetup();
  updateSetup();
  removeSetup();
  testSetup();
  activateSetup();
};
