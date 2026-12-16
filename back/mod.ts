import { lesan, MongoClient } from "lesan";
import {
  accountingPeriods,
  accounts,
  budgetAllocations,
  budgetEncumbrances,
  budgetLines,
  cities,
  consumptions,
  correspondenceCategories,
  correspondenceLinks,
  correspondenceNotifications,
  correspondenceRoutings,
  correspondenceRules,
  correspondences,
  correspondenceSequences,
  correspondenceSignatures,
  correspondenceTemplates,
  costCenters,
  createCorrespondenceIndexes,
  createInventoryIndex,
  createStuffTextIndex,
  createUserTextIndex,
  files,
  fiscalYears,
  goodsReceipts,
  inventories,
  journalEntries,
  journalEntryLines,
  manufacturers,
  organizations,
  paymentOrders,
  processes,
  processSteps,
  purchasingRequests,
  states,
  stepApprovals,
  stockMovements,
  stores,
  stuffs,
  tags,
  tenderOffers,
  tenders,
  units,
  users,
  wareClasses,
  wareGroups,
  wareModels,
  wares,
  wareTypes,
} from "@model";
import { functionsSetup } from "./src/mod.ts";
import { withTimestamps } from "./utils/modelTimestamps.ts";
import { runCorrespondenceAutomation } from "./utils/correspondenceScheduler.ts";

const MONGO_URI = Deno.env.get("MONGO_URI") || "mongodb://127.0.0.1:27017/";
const MONGO_DB = Deno.env.get("MONGO_DB") || "lesanSatek";
const APP_PORT = Deno.env.get("APP_PORT") || 1370;
const ENV = Deno.env.get("ENV") || "development";

export const coreApp = lesan();
const client = await new MongoClient(MONGO_URI).connect();
const db = client.db(MONGO_DB);
coreApp.odm.setDb(db);

export const user = users();
export const file = files();
export const tag = tags();
export const organization = organizations();
export const unit = units();
export const process = processes();
export const processStep = processSteps();
export const purchasingRequest = purchasingRequests();
export const state = states();
export const city = cities();
export const manufacturer = manufacturers();
export const wareType = wareTypes();
export const wareClass = wareClasses();
export const wareGroup = wareGroups();
export const wareModel = wareModels();
export const ware = wares();
export const stuff = stuffs();
export const store = stores();
export const stepApproval = stepApprovals();
export const tender = tenders();
export const tenderOffer = tenderOffers();
export const inventory = inventories();
export const stockMovement = stockMovements();
export const goodsReceipt = goodsReceipts();
export const paymentOrder = paymentOrders();
export const fiscalYear = fiscalYears();
export const budgetLine = budgetLines();
export const budgetAllocation = budgetAllocations();
export const budgetEncumbrance = budgetEncumbrances();
export const consumption = consumptions();
export const account = accounts();
export const accountingPeriod = accountingPeriods();
export const costCenter = costCenters();
export const journalEntry = journalEntries();
export const journalEntryLine = journalEntryLines();
export const correspondence = correspondences();
export const correspondenceRouting = correspondenceRoutings();
export const correspondenceSignature = correspondenceSignatures();
export const correspondenceTemplate = correspondenceTemplates();
export const correspondenceCategory = correspondenceCategories();
export const correspondenceRule = correspondenceRules();
export const correspondenceLink = correspondenceLinks();
export const correspondenceNotification = correspondenceNotifications();
export const correspondenceSequence = correspondenceSequences();

// Every list in the app sorts by `createdAt`, but most `add` acts hand-write
// their validator and never reach the model's `createUpdateAt` defaults. Stamp
// at the model boundary so no write path can silently skip the timestamps.
for (
  const model of [
    user,
    file,
    tag,
    organization,
    unit,
    process,
    processStep,
    purchasingRequest,
    state,
    city,
    manufacturer,
    wareType,
    wareClass,
    wareGroup,
    wareModel,
    ware,
    stuff,
    store,
    stepApproval,
    tender,
    tenderOffer,
    inventory,
    stockMovement,
    goodsReceipt,
    paymentOrder,
    fiscalYear,
    budgetLine,
    budgetAllocation,
    budgetEncumbrance,
    consumption,
    account,
    accountingPeriod,
    costCenter,
    journalEntry,
    journalEntryLine,
    correspondence,
    correspondenceRouting,
    correspondenceSignature,
    correspondenceTemplate,
    correspondenceCategory,
    correspondenceRule,
    correspondenceLink,
    correspondenceNotification,
    correspondenceSequence,
  ]
) {
  withTimestamps(model);
}

export const { setAct, setService, getAtcsWithServices } = coreApp.acts;

export const { selectStruct, getSchemas } = coreApp.schemas;

functionsSetup();

createInventoryIndex();
createUserTextIndex();
createStuffTextIndex();
createCorrespondenceIndexes();

const startCorrespondenceScheduler = (): void => {
  if (Deno.env.get("CORRESPONDENCE_SCHEDULER") !== "true") return;

  const configured = Number(
    Deno.env.get("CORRESPONDENCE_SCHEDULER_INTERVAL_MS") ?? 300000,
  );
  const intervalMs = Number.isFinite(configured) && configured > 0
    ? configured
    : 300000;

  const tick = async (): Promise<void> => {
    try {
      const organizations = await organization.find({
        filters: {},
        projection: { _id: 1 },
      }).toArray();

      for (const row of organizations) {
        const organizationId = String(row._id ?? "");
        if (!organizationId) continue;
        try {
          await runCorrespondenceAutomation({ organizationId });
        } catch {
          // A failing organization must not stop the sweep.
        }
      }
    } catch {
      // The scheduler is best-effort and must never crash the server.
    }
  };

  const timer = setInterval(() => void tick(), intervalMs);
  try {
    Deno.unrefTimer(timer);
  } catch {
    // unrefTimer is optional on older runtimes.
  }
};

startCorrespondenceScheduler();

coreApp.runServer({
  port: Number(APP_PORT),
  typeGeneration: true,
  playground: ENV === "development" ? true : false,
  staticPath: ["/uploads"],
  cors: [
    "http://localhost:3000",
    "http://localhost:3005",
  ],
});
