// Kyra DEMO sample farm. Run through the launcher, which creates it in a temporary folder and
// only switches it in once complete (so an interrupted setup is repaired next time):
//   npm run demo              start the demo (creates the sample farm the first time)
//   npm run demo -- --reset   start over with fresh sample data
// Your real Kyra database (data/kyra-db) is never touched.
import "./env";
import path from "node:path";

export const DEMO_EMAIL = "demo@kyra.demo";
export const DEMO_PASSWORD = "demo-farm-2026";

async function seed(dir: string) {
  // Imported lazily so the env (data dir) is set first.
  const { openEmbedded } = await import("../src/server/db-core");
  const { createUser } = await import("../src/server/auth-core");
  const { createFarm, createInvite, acceptInvite, updateFarmOptions } = await import("../src/server/farms");
  const { addFromLibrary, batchSchedule, createScheduleTasks, getFeedPlan, saveFeedPlan, scheduleKey } = await import("../src/server/cropbook");
  const { recordApplication, saveFertiliser } = await import("../src/server/fertiliser");
  const { createSuccession } = await import("../src/server/season");
  const { saveWorkbook, loadWorkbook } = await import("../src/server/workbook");
  const { recordHarvest, addLog, createTasks, saveStages } = await import("../src/server/operations");
  const { createCustomer, createSale, createExpense } = await import("../src/server/finance");
  const { addDays, todayIn } = await import("../src/domain/dates");
  void saveStages;

  const db = await openEmbedded(dir);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const today = todayIn(tz);
  const owner = await createUser(db, { name: "Demo Owner", email: DEMO_EMAIL, password: DEMO_PASSWORD });
  const worker = await createUser(db, { name: "Demo Worker", email: "worker@kyra.demo", password: DEMO_PASSWORD });
  const farm = await createFarm(db, owner.id, { name: "Demo Farm (sample data)", location: "Sample farm for trying Kyra", timezone: tz, areaUnit: "m2", currency: "USD" });
  await acceptInvite(db, worker.id, (await createInvite(db, owner.id, farm.id, "worker", "Demo worker")).token);
  await updateFarmOptions(db, owner.id, farm.id, { rotationYears: "2", photoChecks: true });

  // Crops from the library, with sample yields and prices (clearly made up for the demo).
  const crops: Record<string, string> = {};
  for (const k of ["tomato", "habanero", "african-eggplant", "aubergine", "okra", "lettuce", "cucumber", "courgette", "onion", "cabbage", "carrot"]) crops[k] = await addFromLibrary(db, owner.id, farm.id, k);
  const wb = await loadWorkbook(db, owner.id, farm.id);
  const sample: Record<string, [string, string, string]> = {
    Tomato: ["3", "kg", "1.50"],
    "Habanero pepper": ["0.8", "kg", "6.00"],
    "African eggplant": ["2", "kg", "2.00"],
    Aubergine: ["2.5", "kg", "1.80"],
    Okra: ["0.6", "kg", "2.50"],
    Lettuce: ["1", "heads", "1.20"],
    Cucumber: ["3", "kg", "1.00"],
    Courgette: ["4", "kg", "1.40"],
    Onion: ["0.15", "kg", "1.10"],
    Cabbage: ["1", "heads", "1.30"],
    Carrot: ["0.1", "kg", "1.00"],
  };
  await saveWorkbook(db, owner.id, farm.id, {
    blocks: [
      { key: "a", values: { name: "Block A", kind: "field", area: "1200", area_unit: "m2", notes: "Sample block" } },
      { key: "b", values: { name: "Block B", kind: "field", area: "900", area_unit: "m2" } },
      { key: "c", values: { name: "Block C", kind: "field", area: "600", area_unit: "m2" } },
      { key: "g", values: { name: "Greenhouse 1", kind: "greenhouse", area: "300", area_unit: "m2" } },
    ],
    crops: wb.crops.map((c) => {
      const s = sample[c.values.name!];
      return { ...c, values: { ...c.values, yield_per_plant: s?.[0] ?? "", yield_unit: s?.[1] ?? "", planned_price: s?.[2] ?? "" } };
    }),
  });
  const refs = (await loadWorkbook(db, owner.id, farm.id)).refs;
  const block = (n: string) => refs.blocks.find((b) => b.label === n)!.id;

  // The demo owner has "reviewed" two library guides, so the demo shows published versions too.
  const { guideState, publishGuide, saveGuideDraft } = await import("../src/server/guides");
  for (const k of ["tomato", "okra"]) {
    const t = { cropId: crops[k]!, scope: "crop" as const };
    await saveGuideDraft(db, owner.id, farm.id, t, (await guideState(db, owner.id, farm.id, t)).published!.stages);
    await publishGuide(db, owner.id, farm.id, t);
  }

  // Fertiliser products and rates — invented for the demo only (a real farm starts with none).
  const fert = {
    npk: await saveFertiliser(db, owner.id, farm.id, { name: "NPK 15-15-15 (sample)", form: "granular", n: "15", p: "15", k: "15" }),
    can: await saveFertiliser(db, owner.id, farm.id, { name: "Calcium nitrate (sample)", form: "granular", n: "15.5", p: "0", k: "0", otherNutrients: "26% CaO" }),
    sop: await saveFertiliser(db, owner.id, farm.id, { name: "Sulphate of potash (sample)", form: "granular", n: "0", p: "0", k: "50", otherNutrients: "18% S" }),
    compost: await saveFertiliser(db, owner.id, farm.id, { name: "Farm compost (sample)", form: "organic", n: "1.5", p: "1", k: "1", notes: "Analysis is a sample figure." }),
    liquid: await saveFertiliser(db, owner.id, farm.id, { name: "Liquid seaweed feed (sample)", form: "liquid", n: "2", p: "1", k: "4", density: "1.1" }),
    aquaponic: await saveFertiliser(db, owner.id, farm.id, { name: "Aquaponic nutrient supplement (sample)", form: "liquid", n: "1", p: "0.5", k: "3", density: "1.05", otherNutrients: "0.5% Fe (chelated)", notes: "Tops up potassium and iron in the greenhouse aquaponic beds. Analysis is a sample figure." }),
  };
  for (const cropId of Object.values(crops)) {
    const plan = await getFeedPlan(db, farm.id, cropId);
    await saveFeedPlan(
      db,
      owner.id,
      farm.id,
      cropId,
      plan.map((f) => {
        const [fertiliserId, rate, rateBasis] = /liquid/i.test(f.feed) ? [fert.liquid, "20", "plant"] : /compost|manure/i.test(f.feed) ? [fert.compost, "1500", "m2"] : /nitrogen/i.test(f.feed) ? [fert.can, "5", "plant"] : /potassium|potash/i.test(f.feed) ? [fert.sop, "6", "plant"] : [fert.npk, "10", "plant"];
        return { id: f.id, day: f.day, repeatEveryDays: f.repeatEveryDays, repeatUntilDay: f.repeatUntilDay, stage: f.stage ?? "", feed: f.feed, how: f.how ?? "", fertiliserId, rate, rateBasis };
      }),
    );
  }

  // Plantings spread over the year: some finished, some growing, some planned.
  const plan: [string, number, number, number, string, string?][] = [
    // crop, first sowing offset (days from today), count, every N days, block, plants
    ["tomato", -150, 2, 28, "Block A", "300"],
    ["habanero", -120, 1, 0, "Block B", "250"],
    ["african-eggplant", -90, 1, 0, "Block C", "160"],
    ["aubergine", -60, 1, 0, "Block B", "180"],
    ["okra", -70, 3, 21, "Block C", "350"],
    ["lettuce", -40, 4, 14, "Greenhouse 1", "400"],
    ["cucumber", -20, 2, 28, "Greenhouse 1", "120"],
    ["courgette", -50, 2, 28, "Block B", "90"],
    ["onion", -160, 1, 0, "Block C", "2500"],
    ["cabbage", -35, 2, 21, "Block A", "400"],
    ["carrot", -80, 3, 21, "Block C", "3000"],
    ["tomato", 30, 2, 21, "Block A", "300"],
  ];
  for (const [k, off, count, every, b, qty] of plan)
    await createSuccession(db, owner.id, farm.id, { cropId: crops[k]!, firstSowing: addDays(today, off), count, everyDays: every, blockId: block(b), quantity: qty });

  // Status from the dates.
  await db.query(
    `UPDATE plantings p SET status = CASE
        WHEN p.ends_on IS NOT NULL AND p.ends_on < $2 THEN 'finished'
        WHEN COALESCE(p.sown_on, p.planted_on) + COALESCE(c.days_to_harvest, 9999) <= $2 THEN 'harvesting'
        WHEN p.planted_on <= $2 THEN 'growing'
        ELSE 'planned' END
       FROM crops c WHERE c.id = p.crop_id AND p.farm_id = $1`,
    [farm.id, today],
  );
  const batches = (await db.query<{ id: string; batch_code: string; status: string; crop_id: string; planted_on: string }>(`SELECT id, batch_code, status, crop_id, planted_on::text AS planted_on FROM plantings WHERE farm_id=$1 ORDER BY planted_on`, [farm.id])).rows;

  // Harvests, sales and costs for what has been picked.
  const cust = await createCustomer(db, owner.id, farm.id, { name: "Central Market (sample)", contact: "—" });
  const cust2 = await createCustomer(db, owner.id, farm.id, { name: "Hotel Restaurant (sample)" });
  let i = 0;
  for (const b of batches.filter((x) => x.status === "finished" || x.status === "harvesting")) {
    const unit = b.crop_id === crops.lettuce || b.crop_id === crops.cabbage ? "heads" : "kg";
    for (let w = 0; w < 4; w++) {
      const qty = 40 + ((i * 37 + w * 13) % 60);
      await recordHarvest(db, worker.id, farm.id, { plantingId: b.id, harvestedOn: addDays(today, -7 * (w + 1)), quantity: qty, unit, grade: w % 2 ? "B" : "A" });
    }
    const price = b.crop_id === crops.cabbage ? "1.30" : unit === "heads" ? "1.20" : b.crop_id === crops.habanero ? "6.00" : "1.60";
    await createSale(db, owner.id, farm.id, {
      soldOn: addDays(today, -10 - i),
      customerId: i % 2 ? cust2 : cust,
      paid: i % 3 === 0 ? "" : undefined,
      lines: [{ description: "", plantingId: b.id, quantity: String(80 + ((i * 29) % 70)), unit, unitPrice: price }],
    });
    i++;
  }
  for (const [d, cat, desc, amt, k] of [
    [-100, "Seeds & plants", "Seed order (sample)", "180.00", "tomato"],
    [-80, "Fertiliser", "Compost and base fertiliser (sample)", "240.00", null],
    [-45, "Fertiliser", "Potassium-rich feed (sample)", "95.50", "habanero"],
    [-30, "Labour", "Harvest help (sample)", "320.00", null],
    [-12, "Fuel", "Pump fuel (sample)", "60.00", null],
  ] as const)
    await createExpense(db, owner.id, farm.id, { spentOn: addDays(today, d), category: cat, description: desc, amount: amt, cropId: k ? crops[k] : undefined });

  // Fertiliser applications for feeding steps already past (the last few days are left open, to try recording them).
  for (const b of batches.filter((x) => x.status !== "planned")) {
    const { items } = await batchSchedule(db, owner.id, farm.id, b.id);
    for (const it of items.filter((x) => x.kind === "feed" && x.date < addDays(today, -4) && x.plan?.amount && x.plan.unit).slice(-6))
      await recordApplication(db, worker.id, farm.id, { appliedOn: it.date, fertiliserId: it.plan!.fertiliserId, plantingId: b.id, amount: it.plan!.amount!, unit: it.plan!.unit!, method: it.plan!.productUnit === "L" ? "fertigation" : "side_dress", scheduleKey: scheduleKey(b.id, it.key) });
  }
  for (const w of [21, 14, 7]) await recordApplication(db, worker.id, farm.id, { appliedOn: addDays(today, -w), fertiliserId: fert.aquaponic, blockId: block("Greenhouse 1"), amount: "4", unit: "L", method: "fertigation", notes: "Added to the fish-tank water for the greenhouse beds (sample)" });
  await recordApplication(db, owner.id, farm.id, { appliedOn: addDays(today, -160), fertiliserId: fert.compost, blockId: block("Block A"), amount: "1.8", unit: "t", method: "base", notes: "Before the first tomatoes (sample)" });

  // Tasks from schedules for growing/planned batches, plus a few everyday ones.
  for (const b of batches.filter((x) => x.status !== "finished")) await createScheduleTasks(db, owner.id, farm.id, b.id);
  await createTasks(db, owner.id, farm.id, { title: "Check irrigation lines in Block A", dueOn: today, assignedTo: worker.id, blockId: block("Block A"), repeatEveryDays: 7, repeatCount: 6 });
  await createTasks(db, owner.id, farm.id, { title: "Clean the nursery trays", dueOn: addDays(today, 1) });
  await addLog(db, worker.id, farm.id, { loggedOn: today, kind: "question", note: "Some lower leaves on the habanero plants are yellow — should we feed earlier? (sample)", plantingId: batches.find((b) => b.crop_id === crops.habanero)?.id });
  await addLog(db, worker.id, farm.id, { loggedOn: addDays(today, -1), kind: "watering", note: "Watered Greenhouse 1 in the morning (sample)", blockId: block("Greenhouse 1") });
  await addLog(db, worker.id, farm.id, { loggedOn: addDays(today, -2), kind: "problem", title: "Drip line leaking in Block A", note: "Third coupling from the header. Gasket replaced, holding for now. (sample)", blockId: block("Block A") });
  await addLog(db, worker.id, farm.id, { loggedOn: addDays(today, -5), kind: "observation", title: "First okra pods at 8 cm", note: "Pods firm and bright. Picking can start this week. (sample)", plantingId: batches.find((b) => b.crop_id === crops.okra)?.id });

  // Beds: three blocks divided up, some batches placed by hand, the rest left for "Find beds".
  const { setBlockBeds, placePlanting } = await import("../src/server/cropmap");
  for (const [name, beds] of [["Block A", "8"], ["Block B", "6"], ["Block C", "6"], ["Greenhouse 1", "4"]] as const) await setBlockBeds(db, owner.id, farm.id, block(name), beds);
  const placedByBlock = new Map<string, number>();
  const withBlock = (await db.query<{ id: string; block_id: string; n: number }>(`SELECT p.id, p.block_id, b.bed_count AS n FROM plantings p JOIN blocks b ON b.id=p.block_id WHERE p.farm_id=$1 AND p.block_id IS NOT NULL AND p.planted_on IS NOT NULL ORDER BY p.planted_on`, [farm.id])).rows;
  for (const [i, p] of withBlock.entries()) {
    if (i % 3 === 2) continue; // every third one waits for the placement helper
    const from = ((placedByBlock.get(p.block_id) ?? 0) % p.n) + 1;
    placedByBlock.set(p.block_id, from);
    await placePlanting(db, owner.id, farm.id, p.id, { blockId: p.block_id, bedFrom: String(from), bedSpan: "1" });
  }

  // Seed lots (suppliers and lot numbers are made up for the demo).
  const { addSeedLot, adjustSeedLot } = await import("../src/server/seeds");
  const lot = (cropKey: string, supplier: string, lotNumber: string, quantity: string, boughtDaysAgo: number, expiresInDays: number, organic = false) =>
    addSeedLot(db, owner.id, farm.id, { cropId: crops[cropKey]!, supplier, lotNumber, quantity, unit: "seeds", purchasedOn: addDays(today, -boughtDaysAgo), expiresOn: addDays(today, expiresInDays), organic, notes: "Sample lot" });
  const tomatoLot = await lot("tomato", "Sample Seeds Co.", "TS-2291", "2000", 200, 420, true);
  await lot("lettuce", "Sample Seeds Co.", "LT-0457", "5000", 150, 90, true);
  await lot("lettuce", "Green Valley Seed (sample)", "GV-118", "3000", 30, 500);
  await lot("okra", "Green Valley Seed (sample)", "GV-342", "1500", 120, 300);
  await lot("cucumber", "Sample Seeds Co.", "CU-9034", "800", 400, -20);
  await lot("habanero", "Sample Seeds Co.", "HB-7710", "600", 90, 600, true);
  await lot("courgette", "Green Valley Seed (sample)", "GV-560", "250", 70, 700);
  await lot("onion", "Sample Seeds Co.", "ON-2045", "5000", 200, 150);
  await lot("cabbage", "Green Valley Seed (sample)", "GV-871", "1200", 60, 500, true);
  await lot("carrot", "Sample Seeds Co.", "CA-3318", "20000", 100, 365, true);
  await adjustSeedLot(db, owner.id, farm.id, tomatoLot, { kind: "seeding", change: "450", movedOn: addDays(today, -120), note: "First tomato sowing (sample)" });
  await adjustSeedLot(db, owner.id, farm.id, tomatoLot, { kind: "purchase", change: "1000", movedOn: addDays(today, -40), note: "Top-up order (sample)" });

  // Times for this week's jobs, so the week board has something to add up (sample numbers).
  await db.query(
    `UPDATE tasks SET estimate_minutes = CASE WHEN title ILIKE 'Feed%' THEN 30 WHEN title ILIKE '%harvest%' THEN 120 WHEN title ILIKE '%irrigation%' THEN 20 WHEN title ILIKE '%transplant%' OR title ILIKE '%plant out%' THEN 90 ELSE 45 END
      WHERE farm_id=$1 AND status='open' AND due_on BETWEEN $2::date - 7 AND $2::date + 21`,
    [farm.id, today],
  );
  await db.close();
  console.log("Demo farm created.");
}

async function main() {
  const i = process.argv.indexOf("--seed-into");
  const dir = i > 0 ? process.argv[i + 1] : null;
  if (!dir) {
    console.log("Start the demo with:  npm run demo   (or double-click Start Kyra Demo.bat)");
    return;
  }
  await seed(path.resolve(dir));
}

main().catch((e) => {
  console.error("Demo setup failed:", e instanceof Error ? e.stack ?? e.message : e);
  process.exit(1);
});
