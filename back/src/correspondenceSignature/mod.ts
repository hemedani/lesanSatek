import { addSetup } from "./add/mod.ts";
import { getSetup } from "./get/mod.ts";
import { getsSetup } from "./gets/mod.ts";
import { signSetup } from "./sign/mod.ts";
import { rejectSetup } from "./reject/mod.ts";
import { countSetup } from "./count/mod.ts";

export const correspondenceSignatureSetup = () => {
  addSetup();
  getSetup();
  getsSetup();
  signSetup();
  rejectSetup();
  countSetup();
};
