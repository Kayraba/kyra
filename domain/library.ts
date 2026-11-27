// Kyra crop library: general starting profiles a farm can choose to copy into its own records.
// Nothing here is added to any farm automatically. Once added, the farm owns and edits the copy.
// Day numbers count from sowing (day 0). Ranges are typical for warm-climate open-field growing
// and vary with variety, season, soil and region — the owner's own experience comes first.
// Feeding steps name the kind of feed and the timing only; amounts come from a soil test or the
// product label. Pest/disease notes never name products or doses.

import { MORE_LIBRARY } from "./library-more";

export type ArtKind =
  | "cucumber" | "habanero" | "tomato" | "african-eggplant" | "aubergine" | "okra" | "lettuce"
  | "carrot" | "beetroot" | "radish" | "onion" | "kale" | "cabbage" | "leafy" | "chard" | "bean" | "pea" | "pepper" | "courgette";

export interface LibraryStage {
  name: string;
  startsDay: number;
  instructions: string;
  workerChecks: string;
  askOwnerWhen: string;
}
export interface LibraryFeed {
  day: number;
  repeatEveryDays?: number;
  repeatUntilDay?: number;
  stage: string;
  feed: string;
  how: string;
}
export interface CropProfile {
  art: ArtKind;
  scientific: string;
  summary: string;
  factors: { sun: string; temperature: string; ph: string; water: string; feeding: string; support: string };
  careTips: string[];
  problems: { problem: string; solution: string }[];
  harvestTips: string[];
  /** How hungry the crop is — a general classification used for bed rotation, not a feeding rate. */
  demand?: "light" | "medium" | "heavy";
  /** Warm-season crops stop growing in the cold; cool-season crops keep going. Used for maturity estimates. */
  season?: "warm" | "cool";
}
export interface LibraryCrop {
  key: string;
  name: string;
  variety: string;
  family: string;
  daysToHarvest: number;
  nurseryDays: number; // 0 = sown directly in the field
  harvestWeeks: number;
  germinationPct: number; // typical seed-packet germination; check your own seed
  spacingCm: number;
  rowSpacingCm: number;
  watering: string;
  profile: CropProfile;
  stages: LibraryStage[];
  feeding: LibraryFeed[];
}

const RATE = "Amount: from your soil test or the product label.";
const ASK_PRODUCT = "Ask the owner — and a local agronomist if needed — before using any spray.";

const CORE: LibraryCrop[] = [
  {
    key: "cucumber",
    name: "Cucumber",
    variety: "",
    family: "Cucurbitaceae",
    daysToHarvest: 56,
    nurseryDays: 0,
    harvestWeeks: 6,
    germinationPct: 85,
    spacingCm: 40,
    rowSpacingCm: 100,
    watering: "Keep soil evenly moist, never waterlogged. Water regularly, especially during flowering and fruiting.",
    profile: {
      art: "cucumber",
      scientific: "Cucumis sativus",
      summary: "Fast, climbing summer crop. Picks for several weeks if harvested often.",
      factors: {
        sun: "6–8 hours daily",
        temperature: "18–30 °C (ideal 20–28 °C)",
        ph: "6.0–7.0, well-drained soil",
        water: "Keep soil moist, not waterlogged",
        feeding: "Balanced fertiliser, higher potash when fruiting",
        support: "Trellis or net for climbing",
      },
      careTips: ["Water regularly, especially during flowering and fruiting.", "Feed every 2–3 weeks with a balanced fertiliser.", "Provide support for vines.", "Remove yellow leaves and spent flowers.", "Check for pests and diseases (aphids, whitefly, powdery mildew)."],
      problems: [
        { problem: "Yellow leaves", solution: "Improve feeding and drainage." },
        { problem: "Powdery mildew", solution: `Improve airflow, remove badly affected leaves. ${ASK_PRODUCT}` },
        { problem: "Aphids", solution: "Insecticidal soap or biological control (e.g. ladybirds). Check undersides of leaves." },
        { problem: "Bitter or misshapen fruit", solution: "Usually uneven watering or heat stress — water steadily." },
      ],
      harvestTips: ["Pick when firm, green and about 15–20 cm long.", "Harvest regularly to encourage more fruit.", "Use sharp scissors or a knife."],
    },
    stages: [
      { name: "Germination (0–7 days)", startsDay: 0, instructions: "Keep the seed bed moist and warm.", workerChecks: "Seeds sprouting evenly; no water standing.", askOwnerWhen: "Fewer than half have come up after 10 days." },
      { name: "Seedling (7–14 days)", startsDay: 7, instructions: "True leaves develop. Water lightly and often.", workerChecks: "Seedlings upright and green; slugs or cutworms.", askOwnerWhen: "Seedlings collapse at the stem." },
      { name: "Vegetative growth (2–4 weeks)", startsDay: 14, instructions: "Plant grows more leaves and vines. Guide vines onto the trellis.", workerChecks: "Vines climbing; leaf colour; aphids under leaves.", askOwnerWhen: "Leaves turn yellow or curl." },
      { name: "Flowering (4–8 weeks)", startsDay: 28, instructions: "Yellow flowers appear. Water regularly; switch to a higher-potash feed.", workerChecks: "Flowers opening; bees visiting; white powder on leaves.", askOwnerWhen: "White powder (mildew) spreads on leaves." },
      { name: "Fruit set (6–10 weeks)", startsDay: 42, instructions: "Small cucumbers form. Keep watering even.", workerChecks: "Fruit growing straight; no yellowing fruit.", askOwnerWhen: "Many small fruits turn yellow and drop." },
      { name: "Harvest (8–14 weeks)", startsDay: 56, instructions: "Pick every 1–2 days at 15–20 cm.", workerChecks: "Fruit size; any oversized fruit left on the vine.", askOwnerWhen: "Plants wilt in the day even when watered." },
    ],
    feeding: [
      { day: -7, stage: "Bed preparation", feed: "Well-rotted compost or manure", how: "Work into the bed before sowing." },
      { day: 21, stage: "Vegetative growth", feed: "Balanced fertiliser (e.g. NPK 10-10-10)", how: `Side-dress along the row, then water in. ${RATE}` },
      { day: 35, repeatEveryDays: 14, repeatUntilDay: 91, stage: "Flowering & fruiting", feed: "Balanced or higher-potash fertiliser", how: `Every 2 weeks while fruiting. ${RATE}` },
    ],
  },
  {
    key: "habanero",
    name: "Habanero pepper",
    variety: "",
    family: "Solanaceae",
    daysToHarvest: 140,
    nurseryDays: 49,
    harvestWeeks: 12,
    germinationPct: 70,
    spacingCm: 50,
    rowSpacingCm: 80,
    watering: "Deep, regular watering; let the top 2–3 cm dry between waterings. Avoid waterlogging and long dry spells (they cause flower drop).",
    profile: {
      art: "habanero",
      scientific: "Capsicum chinense",
      summary: "Very hot, slow-starting pepper. Needs warmth; crops for months once fruiting.",
      factors: {
        sun: "Full sun, 6–8+ hours",
        temperature: "20–32 °C; growth stalls below 15 °C",
        ph: "6.0–6.8, well-drained soil",
        water: "Even moisture, never waterlogged",
        feeding: "Balanced early, potassium + calcium when fruiting",
        support: "Stakes for heavy-bearing plants",
      },
      careTips: ["Germinate warm (25–30 °C) — seeds can take 2–3 weeks.", "Harden off seedlings for a week before transplanting.", "Mulch to keep moisture even.", "Stake plants before they are heavy with fruit.", "Wear gloves when picking and handling fruit."],
      problems: [
        { problem: "Flowers drop without fruit", solution: "Usually heat (>35 °C), drought or very high nitrogen. Water evenly; shade in extreme heat." },
        { problem: "Blossom-end rot (dark patch at fruit tip)", solution: "Keep watering even; make sure the soil has enough calcium." },
        { problem: "Aphids, whitefly, thrips, mites", solution: `Check leaf undersides weekly; remove badly infested leaves; encourage natural enemies. ${ASK_PRODUCT}` },
        { problem: "Damping-off in the nursery", solution: "Clean trays, well-drained mix, don't overwater, good airflow." },
      ],
      harvestTips: ["Pick when fully coloured (orange/red) for full heat and flavour, or green-mature if wanted.", "Cut with a little stem rather than pulling.", "Regular picking keeps plants producing.", "Wear gloves and keep hands away from eyes."],
    },
    stages: [
      { name: "Germination (0–21 days)", startsDay: 0, instructions: "Sow in nursery trays. Keep warm (25–30 °C) and moist.", workerChecks: "Tray moisture; first seedlings appearing.", askOwnerWhen: "Nothing has come up after 3 weeks." },
      { name: "Nursery seedling (3–7 weeks)", startsDay: 21, instructions: "Give full light; water when the surface dries. Harden off in the last week.", workerChecks: "Stems sturdy, not stretched; leaf colour.", askOwnerWhen: "Seedlings fall over at soil level (damping-off)." },
      { name: "Transplant & establishment (7–10 weeks)", startsDay: 49, instructions: "Transplant in the cool of the day; water in well.", workerChecks: "Wilting after transplant; gaps to replace.", askOwnerWhen: "More than 1 in 10 plants die after transplanting." },
      { name: "Vegetative growth (10–13 weeks)", startsDay: 70, instructions: "Keep weeds down; mulch; stake if needed.", workerChecks: "New leaves; aphids/whitefly under leaves.", askOwnerWhen: "Leaves curl, mottle or turn yellow." },
      { name: "Flowering (13–16 weeks)", startsDay: 91, instructions: "Water evenly; switch to potassium-rich feed.", workerChecks: "Flowers holding or dropping.", askOwnerWhen: "Most flowers drop." },
      { name: "Fruit set & ripening (16–20 weeks)", startsDay: 112, instructions: "Keep watering even to avoid blossom-end rot.", workerChecks: "Fruit size; dark patches at fruit tips.", askOwnerWhen: "Fruits show dark sunken patches or rot." },
      { name: "Harvest (20 weeks +)", startsDay: 140, instructions: "Pick coloured fruit every week; wear gloves.", workerChecks: "Ripe fruit left on plants; pest damage.", askOwnerWhen: "Plants wilt suddenly." },
    ],
    feeding: [
      { day: 28, stage: "Nursery", feed: "Diluted balanced liquid feed", how: "Only if seedlings look pale. Use at a weak strength." },
      { day: 42, stage: "Bed preparation", feed: "Compost/manure + balanced base fertiliser", how: `Work into planting holes or rows before transplanting. ${RATE}` },
      { day: 70, stage: "Establishment", feed: "Nitrogen side-dress", how: `About 3 weeks after transplanting. ${RATE}` },
      { day: 91, repeatEveryDays: 21, repeatUntilDay: 224, stage: "Flowering & fruiting", feed: "Potassium-rich fertiliser + calcium source", how: `Every 3 weeks while flowering and fruiting. ${RATE}` },
    ],
  },
  {
    key: "tomato",
    name: "Tomato",
    variety: "",
    family: "Solanaceae",
    daysToHarvest: 100,
    nurseryDays: 35,
    harvestWeeks: 8,
    germinationPct: 85,
    spacingCm: 50,
    rowSpacingCm: 100,
    watering: "Deep watering 2–3 times a week (more in heat). Keep moisture even to avoid cracking and blossom-end rot. Water the soil, not the leaves.",
    profile: {
      art: "tomato",
      scientific: "Solanum lycopersicum",
      summary: "Warm-season fruiting crop. Staking, steady water and potassium at fruiting give the best harvest.",
      factors: {
        sun: "Full sun, 6–8+ hours",
        temperature: "18–29 °C; poor fruit set below 13 °C or above 32 °C",
        ph: "6.0–6.8, well-drained soil",
        water: "Even moisture; water at the base",
        feeding: "Balanced early, potassium + calcium when fruiting",
        support: "Stakes, strings or cages",
      },
      careTips: ["Stake or string plants at transplanting.", "For tall (indeterminate) types, remove side shoots weekly.", "Remove lower leaves touching the soil.", "Mulch to keep moisture even and soil off leaves.", "Rotate: avoid planting after peppers, aubergine or potato."],
      problems: [
        { problem: "Blossom-end rot", solution: "Even watering; enough calcium in the soil." },
        { problem: "Leaf spots / blight", solution: `Remove affected leaves, water at the base, improve airflow. ${ASK_PRODUCT}` },
        { problem: "Fruit cracking", solution: "Irregular watering — keep moisture even." },
        { problem: "Whitefly, leaf miner, mites", solution: `Check leaves weekly; remove infested leaves; sticky traps can help monitor. ${ASK_PRODUCT}` },
        { problem: "Sudden wilting of whole plant", solution: "Possible wilt disease — remove the plant and tell the owner." },
      ],
      harvestTips: ["Pick when fruit starts colouring (breaker stage) — it ripens well off the plant.", "Harvest every 2–3 days.", "Handle gently; don't stack too deep in crates."],
    },
    stages: [
      { name: "Germination (0–10 days)", startsDay: 0, instructions: "Sow in nursery trays; keep warm and moist.", workerChecks: "Even emergence.", askOwnerWhen: "Poor emergence after 10 days." },
      { name: "Nursery seedling (10–35 days)", startsDay: 10, instructions: "Full light; harden off before transplanting.", workerChecks: "Sturdy stems; no stretching.", askOwnerWhen: "Seedlings collapse." },
      { name: "Transplant & vegetative (5–8 weeks)", startsDay: 35, instructions: "Transplant and stake. Remove side shoots on tall types.", workerChecks: "Plants tied up; side shoots; pests under leaves.", askOwnerWhen: "Leaves curl, yellow or show spots." },
      { name: "Flowering (8–10 weeks)", startsDay: 56, instructions: "Switch to potassium-rich feed; keep watering even.", workerChecks: "Flower trusses forming and holding.", askOwnerWhen: "Flowers drop in large numbers." },
      { name: "Fruit set & fill (10–14 weeks)", startsDay: 70, instructions: "Keep tying plants; remove lower leaves.", workerChecks: "Fruit size; dark patches at fruit ends; cracking.", askOwnerWhen: "Fruits rot or show dark sunken ends." },
      { name: "Harvest (14 weeks +)", startsDay: 100, instructions: "Pick at first colour every 2–3 days.", workerChecks: "Ripe fruit; split fruit; pests.", askOwnerWhen: "Whole plants wilt." },
    ],
    feeding: [
      { day: 21, stage: "Nursery", feed: "Diluted balanced liquid feed", how: "Only if seedlings are pale. Weak strength." },
      { day: 30, stage: "Bed preparation", feed: "Compost/manure + balanced base fertiliser", how: `Work into rows before transplanting. ${RATE}` },
      { day: 56, stage: "First flowers", feed: "Nitrogen side-dress", how: `Light side-dress as first trusses appear. ${RATE}` },
      { day: 63, repeatEveryDays: 14, repeatUntilDay: 154, stage: "Fruiting", feed: "Potassium-rich fertiliser + calcium source", how: `Every 2 weeks during fruiting. ${RATE}` },
    ],
  },
  {
    key: "african-eggplant",
    name: "African eggplant",
    variety: "",
    family: "Solanaceae",
    daysToHarvest: 110,
    nurseryDays: 35,
    harvestWeeks: 12,
    germinationPct: 75,
    spacingCm: 60,
    rowSpacingCm: 90,
    watering: "Regular watering; tolerates short dry spells but fruit is best with even moisture.",
    profile: {
      art: "african-eggplant",
      scientific: "Solanum aethiopicum (garden egg / nakati / gilo)",
      summary: "Hardy warm-climate crop grown for its small round fruit (and leaves in some types). Long harvest season.",
      factors: {
        sun: "Full sun",
        temperature: "25–35 °C; slows below 18 °C",
        ph: "5.5–6.8, well-drained soil",
        water: "Regular, even moisture",
        feeding: "Balanced early, potassium when fruiting",
        support: "Usually none; stake tall plants",
      },
      careTips: ["Raise seedlings in a nursery and transplant at 4–6 leaves.", "Keep weed-free in the first 6 weeks.", "Pick fruit regularly to keep plants bearing.", "For leaf types, harvest young shoots and leaves regularly.", "Rotate away from tomato, pepper and aubergine."],
      problems: [
        { problem: "Holes in shoots and fruit (fruit & shoot borer)", solution: "Cut off and destroy wilted shoot tips and bored fruit every week; tell the owner if it spreads." },
        { problem: "Sudden wilting (possible bacterial wilt)", solution: "Remove the plant with its soil; avoid replanting the same family there." },
        { problem: "Mites and aphids", solution: `Check leaf undersides; remove badly affected leaves. ${ASK_PRODUCT}` },
      ],
      harvestTips: ["Pick fruit firm and glossy, before seeds harden.", "Harvest every 3–5 days.", "Cut with a little stem; handle gently."],
    },
    stages: [
      { name: "Germination (0–14 days)", startsDay: 0, instructions: "Sow in nursery; keep warm and moist.", workerChecks: "Emergence.", askOwnerWhen: "Poor emergence after 2 weeks." },
      { name: "Nursery seedling (2–5 weeks)", startsDay: 14, instructions: "Full light; harden off before transplant.", workerChecks: "Sturdy seedlings with 4–6 leaves.", askOwnerWhen: "Seedlings collapse." },
      { name: "Transplant & vegetative (5–10 weeks)", startsDay: 35, instructions: "Transplant in cool weather; weed; mulch.", workerChecks: "Wilting shoot tips (borer); mites.", askOwnerWhen: "Whole plants wilt." },
      { name: "Flowering (10–12 weeks)", startsDay: 70, instructions: "Keep watering even; potassium-rich feed.", workerChecks: "Flowers holding.", askOwnerWhen: "Most flowers drop." },
      { name: "Fruit set (12–16 weeks)", startsDay: 84, instructions: "Remove bored fruit; keep weeding.", workerChecks: "Holes in fruit; fruit size.", askOwnerWhen: "Many fruits have holes." },
      { name: "Harvest (16 weeks +)", startsDay: 110, instructions: "Pick every 3–5 days.", workerChecks: "Overripe fruit left on plants.", askOwnerWhen: "Yield drops sharply." },
    ],
    feeding: [
      { day: 30, stage: "Bed preparation", feed: "Compost/manure + balanced base fertiliser", how: `Into planting holes before transplanting. ${RATE}` },
      { day: 56, stage: "Vegetative", feed: "Nitrogen side-dress", how: `About 3 weeks after transplanting. ${RATE}` },
      { day: 77, repeatEveryDays: 21, repeatUntilDay: 196, stage: "Flowering & fruiting", feed: "Potassium-rich or balanced fertiliser", how: `Every 3 weeks while fruiting. ${RATE}` },
    ],
  },
  {
    key: "aubergine",
    name: "Aubergine",
    variety: "",
    family: "Solanaceae",
    daysToHarvest: 120,
    nurseryDays: 49,
    harvestWeeks: 10,
    germinationPct: 75,
    spacingCm: 60,
    rowSpacingCm: 90,
    watering: "Deep, regular watering; mulch to keep moisture even. Avoid waterlogging.",
    profile: {
      art: "aubergine",
      scientific: "Solanum melongena (eggplant / brinjal)",
      summary: "Heat-loving fruiting crop. Needs a long warm season; stake for heavy fruit.",
      factors: {
        sun: "Full sun, 6–8+ hours",
        temperature: "22–30 °C; growth stops below 15 °C",
        ph: "5.5–6.8, well-drained soil",
        water: "Even moisture; mulch",
        feeding: "Balanced early, potassium when fruiting",
        support: "Stake each plant",
      },
      careTips: ["Germinate warm (25–30 °C); transplant at 6–8 weeks.", "Stake plants before fruit gets heavy.", "Pinch the growing tip at about 45 cm for bushier plants (optional).", "Remove damaged shoots and fruit weekly.", "Rotate away from tomato, pepper and potato."],
      problems: [
        { problem: "Fruit & shoot borer", solution: "Cut out wilted shoot tips and bored fruit weekly and destroy them; tell the owner if it spreads." },
        { problem: "Spider mites (fine webbing, speckled leaves)", solution: `Check leaf undersides in dry weather; remove badly affected leaves. ${ASK_PRODUCT}` },
        { problem: "Wilting (wilt diseases)", solution: "Remove affected plants; rotate the block." },
        { problem: "Flea beetles (small holes in leaves)", solution: "Usually only harmful to young plants — protect seedlings." },
      ],
      harvestTips: ["Pick when the skin is glossy and the flesh springs back when pressed.", "Dull skin and brown seeds mean overripe.", "Cut with a knife, leaving the green cap and a little stem."],
    },
    stages: [
      { name: "Germination (0–14 days)", startsDay: 0, instructions: "Sow in nursery trays; keep warm.", workerChecks: "Emergence.", askOwnerWhen: "Poor emergence after 2 weeks." },
      { name: "Nursery seedling (2–7 weeks)", startsDay: 14, instructions: "Full light; harden off in the last week.", workerChecks: "Sturdy seedlings; flea beetle holes.", askOwnerWhen: "Seedlings collapse." },
      { name: "Transplant & vegetative (7–11 weeks)", startsDay: 49, instructions: "Transplant; stake; mulch.", workerChecks: "Wilting shoot tips; mites.", askOwnerWhen: "Whole plants wilt." },
      { name: "Flowering (11–13 weeks)", startsDay: 77, instructions: "Potassium-rich feed; even watering.", workerChecks: "Flowers holding.", askOwnerWhen: "Most flowers drop." },
      { name: "Fruit set (13–17 weeks)", startsDay: 91, instructions: "Remove bored fruit; keep plants tied.", workerChecks: "Holes in fruit; fruit size.", askOwnerWhen: "Many fruits damaged." },
      { name: "Harvest (17 weeks +)", startsDay: 120, instructions: "Pick glossy fruit weekly.", workerChecks: "Dull, overripe fruit left on plants.", askOwnerWhen: "Yield drops sharply." },
    ],
    feeding: [
      { day: 42, stage: "Bed preparation", feed: "Compost/manure + balanced base fertiliser", how: `Into planting holes before transplanting. ${RATE}` },
      { day: 70, stage: "Vegetative", feed: "Nitrogen side-dress", how: `About 3 weeks after transplanting. ${RATE}` },
      { day: 84, repeatEveryDays: 21, repeatUntilDay: 196, stage: "Flowering & fruiting", feed: "Potassium-rich fertiliser", how: `Every 3 weeks while fruiting. ${RATE}` },
    ],
  },
  {
    key: "okra",
    name: "Okra",
    variety: "",
    family: "Malvaceae",
    daysToHarvest: 55,
    nurseryDays: 0,
    harvestWeeks: 8,
    germinationPct: 70,
    spacingCm: 40,
    rowSpacingCm: 75,
    watering: "Water regularly while establishing; established plants tolerate dry spells but pods are better with steady moisture.",
    profile: {
      art: "okra",
      scientific: "Abelmoschus esculentus",
      summary: "Heat-loving, sown directly. Pods grow fast — pick every 1–2 days.",
      factors: {
        sun: "Full sun",
        temperature: "24–32 °C; poor below 15 °C",
        ph: "6.0–7.0, well-drained soil",
        water: "Steady moisture for pods",
        feeding: "Moderate; balanced, then potassium",
        support: "Not usually needed",
      },
      careTips: ["Soak seed overnight before sowing for faster germination.", "Sow directly once the soil is warm.", "Thin seedlings to final spacing.", "Pick pods every 1–2 days — big pods turn woody.", "Wear gloves and long sleeves: some types have prickly hairs."],
      problems: [
        { problem: "Yellow-veined, mottled leaves (virus spread by whitefly)", solution: "Remove affected plants early; control weeds; tell the owner." },
        { problem: "Aphids", solution: "Insecticidal soap or biological control; check leaf undersides." },
        { problem: "Pod borer", solution: "Remove and destroy bored pods." },
        { problem: "Stunted plants with knotted roots", solution: "Root-knot nematodes — rotate and add organic matter; tell the owner." },
      ],
      harvestTips: ["Pick pods 7–10 cm long, about 4–6 days after flowering.", "Harvest every 1–2 days.", "Cut with a knife; pods bruise easily."],
    },
    stages: [
      { name: "Germination (0–10 days)", startsDay: 0, instructions: "Sow soaked seed into warm, moist soil.", workerChecks: "Emergence; gaps.", askOwnerWhen: "Poor emergence after 10 days." },
      { name: "Seedling (10–21 days)", startsDay: 10, instructions: "Thin to final spacing; weed.", workerChecks: "Even stand; cutworm damage.", askOwnerWhen: "Many seedlings cut off at the base." },
      { name: "Vegetative growth (3–6 weeks)", startsDay: 21, instructions: "Weed; water steadily.", workerChecks: "Leaf colour; yellow-veined leaves; aphids.", askOwnerWhen: "Leaves show yellow vein patterns." },
      { name: "Flowering (6–8 weeks)", startsDay: 42, instructions: "Potassium-rich feed; keep watering.", workerChecks: "Flowers opening daily.", askOwnerWhen: "Flowers drop without pods." },
      { name: "Harvest (8 weeks +)", startsDay: 55, instructions: "Pick pods at 7–10 cm every 1–2 days.", workerChecks: "Oversized pods left on plants; pod borer holes.", askOwnerWhen: "Many pods damaged." },
    ],
    feeding: [
      { day: -7, stage: "Bed preparation", feed: "Compost/manure + balanced base fertiliser", how: `Work into the bed before sowing. ${RATE}` },
      { day: 28, stage: "Vegetative", feed: "Nitrogen side-dress", how: `Light side-dress about 4 weeks after sowing. ${RATE}` },
      { day: 45, repeatEveryDays: 21, repeatUntilDay: 105, stage: "Flowering & harvest", feed: "Balanced or potassium-rich fertiliser", how: `Every 3 weeks while picking. ${RATE}` },
    ],
  },
  {
    key: "lettuce",
    name: "Lettuce",
    variety: "",
    family: "Asteraceae",
    daysToHarvest: 60,
    nurseryDays: 25,
    harvestWeeks: 2,
    germinationPct: 85,
    spacingCm: 30,
    rowSpacingCm: 35,
    watering: "Shallow roots: light, frequent watering, keeping the soil evenly moist. Water early in the day.",
    profile: {
      art: "lettuce",
      scientific: "Lactuca sativa",
      summary: "Cool-season leafy crop. Quick to harvest; bolts (goes to seed) in heat.",
      factors: {
        sun: "Sun to part-shade (shade helps in heat)",
        temperature: "15–20 °C ideal; bolts above about 25 °C",
        ph: "6.0–7.0, fertile, moist soil",
        water: "Frequent light watering",
        feeding: "Moderate nitrogen",
        support: "None",
      },
      careTips: ["Sow shallow — seed needs light to germinate and may not germinate in hot soil.", "Use shade netting in hot weather.", "Sow small batches every 2–3 weeks for a steady supply.", "Keep weed-free; roots are shallow.", "Harvest in the cool of the morning."],
      problems: [
        { problem: "Bolting (tall flower stem, bitter leaves)", solution: "Heat or long days — harvest early, use shade, choose heat-tolerant varieties." },
        { problem: "Brown leaf edges (tipburn)", solution: "Uneven watering / calcium uptake — water steadily." },
        { problem: "Aphids", solution: "Insecticidal soap or biological control; check inside heads." },
        { problem: "Slugs and snails", solution: "Hand-pick in the evening; keep borders clear." },
        { problem: "Yellow patches with grey mould underneath", solution: `Downy mildew — improve airflow, water in the morning. ${ASK_PRODUCT}` },
      ],
      harvestTips: ["Head types: cut when the head is firm.", "Leaf types: pick outer leaves as needed.", "Harvest in the morning and keep cool and shaded."],
    },
    stages: [
      { name: "Germination (0–7 days)", startsDay: 0, instructions: "Sow shallow in trays; keep cool and moist.", workerChecks: "Emergence.", askOwnerWhen: "Poor emergence (often hot soil)." },
      { name: "Nursery seedling (1–4 weeks)", startsDay: 7, instructions: "Light watering; shade if hot.", workerChecks: "Seedlings compact, not stretched.", askOwnerWhen: "Seedlings collapse." },
      { name: "Transplant & leaf growth (4–6 weeks)", startsDay: 25, instructions: "Transplant in cool weather; water often.", workerChecks: "Wilting; slugs; aphids.", askOwnerWhen: "Many plants wilt after transplant." },
      { name: "Head forming (6–8 weeks)", startsDay: 42, instructions: "Keep moisture even; shade in heat.", workerChecks: "Brown leaf edges; a tall centre stem (bolting).", askOwnerWhen: "Plants start bolting." },
      { name: "Harvest (8–10 weeks)", startsDay: 60, instructions: "Cut firm heads in the morning.", workerChecks: "Heads ready; any bolting.", askOwnerWhen: "Many heads bolt before harvest." },
    ],
    feeding: [
      { day: 20, stage: "Bed preparation", feed: "Compost/manure + balanced base fertiliser", how: `Work into the bed before transplanting. ${RATE}` },
      { day: 35, stage: "Leaf growth", feed: "Nitrogen-rich feed", how: `Light side-dress or liquid feed. ${RATE}` },
    ],
  },
];

// General classifications for the original crops: how hungry, and warm- or cool-season.
const TRAITS: Record<string, Pick<CropProfile, "demand" | "season">> = {
  cucumber: { demand: "heavy", season: "warm" },
  habanero: { demand: "medium", season: "warm" },
  tomato: { demand: "heavy", season: "warm" },
  "african-eggplant": { demand: "medium", season: "warm" },
  aubergine: { demand: "heavy", season: "warm" },
  okra: { demand: "medium", season: "warm" },
  lettuce: { demand: "light", season: "cool" },
};

export const LIBRARY: LibraryCrop[] = [...CORE.map((c) => ({ ...c, profile: { ...c.profile, ...TRAITS[c.key] } })), ...MORE_LIBRARY];

export const libraryByKey = (k: string) => LIBRARY.find((c) => c.key === k) ?? null;
