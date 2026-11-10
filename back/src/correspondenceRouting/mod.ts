import { addSetup } from "./add/mod.ts";
import { getSetup } from "./get/mod.ts";
import { getsSetup } from "./gets/mod.ts";
import { updateSetup } from "./update/mod.ts";
import { removeSetup } from "./remove/mod.ts";
import { countSetup } from "./count/mod.ts";
import { markReadSetup } from "./markRead/mod.ts";
import { decideSetup } from "./decide/mod.ts";
import { completeSetup } from "./complete/mod.ts";
import { getMyTasksSetup } from "./getMyTasks/mod.ts";

export const correspondenceRoutingSetup = () => {
  addSetup();
  getSetup();
  getsSetup();
  updateSetup();
  removeSetup();
  countSetup();
  markReadSetup();
  decideSetup();
  completeSetup();
  getMyTasksSetup();
};
