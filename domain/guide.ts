// The farmer's guide: how to use Kyra. It explains the software; the one exception is the aquaponic
// feed section, general practice the owner asked for, which still leaves amounts to the label and to tests.
export interface GuideSection {
  id: string;
  title: string;
  body: string[]; // paragraphs / steps
}

export const GUIDE: GuideSection[] = [
  {
    id: "start",
    title: "Getting started in 4 steps",
    body: [
      "1. Create an account (top right of the home page: “Create account”). Your account starts completely empty.",
      "2. Create your farm. Give it a name and pick its time zone — this decides what “today” means for tasks and growth stages.",
      "3. Open the Workbook. On the Blocks sheet add your fields, blocks or greenhouses. On the Crops sheet add each crop (and variety) you grow. Press Save.",
      "4. On the Planting batches sheet add one row per planting. Then open the Today page to see what needs doing.",
      "The Today page shows a “Getting started” checklist until each step is done, with a button for the next step.",
    ],
  },
  {
    id: "signin",
    title: "Signing in, signing out and other devices",
    body: [
      "Use “Sign in” with your email and password. Everything you save is stored in the farm database on the server, not in the browser.",
      "Signing out (top right) does not delete anything. Sign in again — on the same or another browser — and your records are there.",
      "Other devices (a phone in the field) can use Kyra when they can reach the computer or server running it. See the README for running it on your home network or online.",
      "Forgot your password? There is no email reset yet. Another owner of the farm cannot see your password, so keep it somewhere safe. The person running Kyra can reset it (see README).",
    ],
  },
  {
    id: "today",
    title: "The Today page",
    body: [
      "“To do today” lists open tasks that are due today or overdue. Tick the box to mark one done; you can add a note about what you found.",
      "“Growing now” lists every active batch with the day count since planting and the stage it is in — with the owner's instructions for that stage: what to do, what to check, and when to ask the owner.",
      "“Questions for the owner” shows field-log entries that need the owner's attention.",
    ],
  },
  {
    id: "workbook",
    title: "The Workbook (Excel-style sheets)",
    body: [
      "Three sheets: Crops (reusable information about each crop), Planting batches (each individual planting), and Blocks & fields.",
      "Click any cell and type. Enter or the arrow keys move between cells. You can edit many rows on all three sheets and then press “Save changes” once.",
      "Yellow rows are changed, green rows are new, red cells need fixing. Click a cell to see what it expects in the help line above the table.",
      "Saving is all-or-nothing: if any cell has a problem, nothing is saved, and the problem cells are shown in red. Fix them and save again.",
      "If two people edit the same row at the same time, the second save is refused with “Someone else changed this row” instead of silently overwriting. Reload to see the latest.",
      "Undo (Ctrl+Z or the Undo button) steps back through your edits. “Discard” throws away all unsaved changes.",
      "Use the copy button to duplicate a row (handy for a new batch like the last one) and the X button to remove one. A crop or block that batches still use cannot be removed.",
    ],
  },
  {
    id: "batches",
    title: "Crops vs planting batches",
    body: [
      "A crop (e.g. Tomato — Roma) holds information you reuse: days to harvest, default spacing, default watering, notes, and your stage guide.",
      "A planting batch (e.g. TOM-2026-01) is one planting of that crop: its own planting date, block, quantity, spacing, watering, expected harvest and notes.",
      "You can have as many batches of the same crop as you like. Each keeps its own values — editing one batch never changes another.",
      "When you create a batch and leave spacing or watering blank, Kyra copies the crop's default at that moment. Changing the crop's defaults later does not change batches that already exist.",
      "Expected harvest is calculated as planting date + the crop's days to harvest, unless you type a date for that batch.",
    ],
  },
  {
    id: "paste",
    title: "Pasting from Excel",
    body: [
      "Select cells in Excel or Google Sheets and copy (Ctrl+C). In Kyra, click the cell where the top-left value should go and paste (Ctrl+V).",
      "Kyra fills cells to the right and down, adding rows as needed. If your first copied row is the column headings, Kyra skips it.",
      "Columns must be in the same order as Kyra's sheet. Dates can be 2026-04-15 or 15/04/2026. For the Crop column, type the crop exactly as on the Crops sheet, e.g. “Tomato — Roma” or “Tomato (Roma)”.",
      "Pasted rows are not saved until you press Save.",
    ],
  },
  {
    id: "import",
    title: "Importing and exporting Excel files",
    body: [
      "“Download Excel” gives you an .xlsx file with all three sheets. It is a full backup of these records.",
      "You can edit that file in Excel and import it back with “Import Excel / CSV”. Rows that still have their Kyra ID update the matching record; rows without one are added (or matched by crop name + variety, block name, or batch name).",
      "Import never saves straight away. The rows appear in the grid highlighted for review; check them, fix anything red, then press Save.",
      "CSV files work too — one sheet per file. Use the same column headings as the Kyra export.",
    ],
  },
  {
    id: "guides",
    title: "Crop guides: your instructions per stage",
    body: [
      "Open “Crop guides”, pick a crop, and add a stage for each phase you manage differently (for example establishment, flowering, fruit set, harvest).",
      "For each stage set the day it starts (days after planting) and write: what to do, what workers should check, and when they must ask you before acting.",
      "Kyra places every batch in a stage by counting days from that batch's own planting date, so two batches of the same crop can be in different stages.",
      "Kyra does not write these instructions for you and does not add growing advice of its own. Only what you write appears.",
    ],
  },
  {
    id: "tasks",
    title: "Tasks",
    body: [
      "Owners and managers add tasks: a short title, due date, who does it, and optionally a batch or block and instructions.",
      "Tick “Repeat this task” for regular jobs, e.g. every 7 days, 8 times.",
      "Workers can complete tasks assigned to them or to “Anyone”, and add a note. Done tasks keep who did them and when.",
    ],
  },
  {
    id: "harvests",
    title: "Harvests",
    body: [
      "Record each harvest against the batch it came from: date, quantity, unit (kg, crates, …), optional grade and notes.",
      "Totals are added per crop and per unit. Different units are never added together.",
      "Pressing “Record harvest” twice by accident only saves it once.",
    ],
  },
  {
    id: "log",
    title: "Field log and questions",
    body: [
      "Anyone on the farm (except viewers) can add a note: something they saw, watering or feeding done, a problem, or a question.",
      "Choose “Question for the owner” — or tick “The owner needs to look at this” — and it appears on the owner's Today page until it is marked as answered.",
      "A note can have a short title and one photo. The photo is shrunk on your device before it is sent, saved with the note, and visible to everyone on the farm. (This is separate from the photo check, which does not keep photos.)",
      "A note about a batch is filed under that batch's block too. Search the log by any word — title, note, crop, batch or block — or filter by type and block.",
    ],
  },
  {
    id: "team",
    title: "Team members and roles",
    body: [
      "Owner: everything, including people and farm settings. Manager: plans crops and batches, edits the workbook, assigns tasks. Worker: sees the plan, completes tasks, records harvests and notes. Viewer: read-only.",
      "To add someone, go to Team & settings → “Create invite link”, choose a role and send them the link. It works once and expires after 7 days.",
      "A farm always keeps at least one owner.",
    ],
  },
  {
    id: "assistant",
    title: "The assistant (Gemini)",
    body: [
      "Ask questions about your own records in plain language, e.g. “Which batches are due to harvest in the next two weeks?”.",
      "It reads your records only and cannot change anything. It is instructed not to invent figures and to say when the answer isn't in your records.",
      "It will not diagnose pests or diseases or give chemical doses.",
      "It needs a Gemini API key set by whoever runs Kyra (see README). Without it, everything else works normally.",
    ],
  },
  {
    id: "library",
    title: "Crop library (tomato, habanero, okra, lettuce and more)",
    body: [
      "Crops & library → Crop library shows ready-made profiles: cucumber, habanero pepper, tomato, African eggplant, aubergine, okra and lettuce.",
      "Each has growth stages with pictures, key factors (sun, temperature, soil pH, water, feeding, support), care tips, common problems, harvest tips and a feeding plan from nursery to harvest.",
      "Nothing is added to your farm until you press “Add to my farm”. Then it's your copy: change the numbers in the Workbook, the stages in the stage guide and the feeding plan on the crop page.",
      "The crop charts table compares nursery days, days to harvest, spacing, plants per 100 m² and germination for all library crops.",
      "Library values are general guidance for warm-climate field growing. Feeding steps name the type and timing of feed only — amounts come from your soil test or the product label.",
    ],
  },
  {
    id: "season",
    title: "Season plan, successions and seeds",
    body: [
      "Season plan shows every planting with its crop picture and a calendar bar through its stages: nursery, growing, flowering and harvest. The vertical line is today.",
      "Days count from sowing. If a batch has no “Sown in nursery” date, Kyra uses the planting date minus the crop's nursery days.",
      "“Plan plantings” creates successions: e.g. lettuce every 14 days, 6 times. Preview the dates first, then create the planned batches. Leave plants empty to work it out from the block's area and the crop's spacing.",
      "Plantings are grouped by crop. Each group's heading adds up its plantings, plants, planned harvest and planned revenue; click it to fold the group away. Successions are numbered 1/3, 2/3…",
      "Seed order (on the Seeds page) lists seeds to buy for planned batches: plants ÷ germination rate + 15% spare, less what is in stock. Track each crop as to order, ordered or received.",
      "Planned harvest and revenue come from each crop's expected yield per plant and planned price (Workbook → Crops) — your own estimates.",
    ],
  },
  {
    id: "board",
    title: "Week board and time estimates",
    body: [
      "Tasks → “Week board” shows one week, Monday to Sunday, a column per day. Each card has the crop and batch, the job, its block, who it is assigned to and the time it needs.",
      "At the top of each day: the forecast (the last one loaded on the Weather page) and the estimated time — the sum of the times on that day's open jobs. Jobs without a time are counted separately.",
      "Times are yours. Set one when you add a task, or pick it on the card (owners and managers). Kyra never guesses how long a job takes.",
      "Tick a card to mark it done. A confirmation appears at the bottom of the screen with “Undo” for a few seconds.",
      "Use the arrows for other weeks. Open jobs left over from earlier weeks are listed above the current week.",
    ],
  },
  {
    id: "seeds",
    title: "Seed inventory and seed order",
    body: [
      "Seeds → “Add a seed lot” records one packet or bag: crop, supplier, lot number, quantity, purchase and expiry dates, and whether it is organic, treated or pelleted. Nothing is preloaded.",
      "Each lot has a ledger. Its balance is always the sum of its movements: seeds received (+), seeds used (−) and count corrections (±). “Adjust stock” adds a movement; the balance can't go below zero.",
      "When a batch's “sow” task from its schedule is ticked off, the seeds come out of that crop's lots automatically, soonest expiry first. Seeds sown = plants ÷ germination rate, rounded up. Reopening the task puts them back.",
      "This needs a plant count on the batch and a lot counted in seeds. Lots counted in grams are only changed by hand, and expired lots are never used.",
      "A lot is “expiring soon” within 120 days of its expiry date. Use the Expiring and Organic filters to find lots quickly.",
      "Seed order, below the inventory, lists what the planned batches need (plants ÷ germination rate + 15% spare), what is in stock, and what is left to buy.",
    ],
  },
  {
    id: "crop-map",
    title: "Crop map: beds, rotation and the score",
    body: [
      "Crop map shows every bed of every block through the year. Each bar is a planting, from the day it goes into the ground until the bed is free again, coloured by plant family.",
      "First say how many beds each block has. Then give a planting its first bed and the number of beds it needs — from the “Not on a bed” list.",
      "The score is the average of four things read from your own plan: plantings that have a bed; a plant family not following itself in the same bed; a heavy feeder not following a heavy feeder; and beds not used by two plantings at once.",
      "Rotation uses your rotation gap (Team & settings). With no gap set, only “the same family straight after itself” is counted. Feeder class is general knowledge that comes with library crops; your own crops are not judged on it.",
      "“Find beds” tries many layouts for the plantings without beds and shows the best one, with the score before and after. Nothing is saved until you press Apply. Plantings that already have beds are never moved, and a planting that has a block stays in it.",
      "Moving a batch to another block anywhere in Kyra takes it off its old beds.",
    ],
  },
  {
    id: "climate",
    title: "Climate and maturity estimates",
    body: [
      "Weather → “Climate at your farm” loads last year's daily temperatures for the farm's location once (owners and managers), then keeps a summary: average lows and highs by month, frost days, and the day length at your latitude.",
      "The frost window is the last day with a low of 0 °C or below before the growing season and the first one after it — for that one year. Frost dates move from year to year.",
      "“Days to maturity, by sowing month” is an estimate for crops added from the library. The days on the packet are taken as time needed in good growing weather; a day counts for less when the month is colder than the crop likes or the day is shorter than 12 hours.",
      "It is a rough guide shown next to your plan. It never changes a batch's dates, tasks or harvest estimate.",
    ],
  },
  {
    id: "dashboard",
    title: "Dashboard",
    body: [
      "Plantings, planned revenue (counted in the months it's harvested), sales so far and open tasks for the season.",
      "Revenue by month shows peaks — if most income falls in one month, successions can spread it out.",
      "Block occupancy by month shows how full your blocks are; low months are space you could still use.",
      "Crop distribution shows plantings, plants and approximate area per crop. The workload graph shows the next 26 weeks of work by kind: nursery, sowing and planting, feeding, harvest and other.",
    ],
  },
  {
    id: "schedule",
    title: "A batch's schedule: nursery to harvest",
    body: [
      "Each batch page lists its steps with dates: sow in the nursery, transplant (or sow directly), feeding steps from the crop's feeding plan, each new stage, and the start of harvest.",
      "Press “Add upcoming steps to tasks” to put them on the task list. Steps already added are never added twice.",
      "Tasks → “By day (2 weeks)” shows the work day by day. Managers can move a task to another day with “Move to”.",
    ],
  },
  {
    id: "moving",
    title: "Moving a batch: what happens to its tasks",
    body: [
      "When you change a batch's dates or block — on its page, in the Workbook, or by placing it in a block — Kyra first shows “Check what this change does”. Nothing is saved until you press “Confirm and save”.",
      "Will move: open tasks that came from the batch's schedule go to their new dates. They stay the same tasks, with the same person and notes.",
      "Stay as they are: tasks already done, and tasks you moved to another day yourself.",
      "Your decision: older tasks whose date Kyra can't explain. Choose to keep the date or move it.",
      "No longer in this batch's schedule: steps that fall away (for example feeding after the block is needed again). Mark them, remove them, or keep them as ordinary tasks. Marked tasks say so on Tasks and on the phone.",
      "The preview also shows the harvest estimate before and after, and any new warning that two batches share a block or that a crop family returns too soon.",
      "If someone else changed the batch or one of its tasks while you were looking, Kyra stops and shows the up-to-date preview instead of saving.",
      "Tasks you added yourself are never changed by a batch move.",
    ],
  },
  {
    id: "versions",
    title: "Guide versions, your own guide for a block or batch, and confirming a stage",
    body: [
      "On a crop's page, change the stage guide and press “Save draft”. A draft is only seen by owners and managers. When it is right, the owner presses “Publish version N” — from then on workers see it. Earlier versions stay listed under “Earlier versions”.",
      "For each stage you can say where the advice comes from: a research source, an equipment manual, something tested on this plantation, or an idea still being tested. Kyra never fills this in for you.",
      "A guide from the crop library is a starting point. It is marked “not reviewed by the owner yet” until the owner publishes a version of it.",
      "One block different? On the crop's page choose “Guide for: Only Block …”. One batch different? Open the batch and use “A separate guide for this batch only”. The batch page always says which guide it follows.",
      "Stages are estimated from the calendar (days since sowing). On the batch page the owner or a manager can “Confirm stage”: pick the stage you actually saw and write what you saw. Kyra then shows that stage, who confirmed it and when — and still shows what the calendar would say. “Go back to the calendar estimate” undoes it; the note is kept.",
      "Every field note, harvest, fertiliser application and finished task remembers the guide version that applied at the time. Records from before versions existed have none.",
    ],
  },
  {
    id: "fertiliser",
    title: "Fertiliser: products, your rates and what was applied",
    body: [
      "Kyra keeps three things: the fertilisers you use, the rate you decided for each feeding step, and what was actually put on. It adds and multiplies your numbers. It never recommends a product, a rate or an amount — those come from your soil test, your agronomist or the label.",
      "1. Products. Open Fertiliser → “Products & what to buy” and add each fertiliser, compost or feed you use: its name and the three numbers on the bag (N, P₂O₅, K₂O — a 15-15-15 bag is 15, 15 and 15). For a liquid, also give its density (kg per litre) if you want its nutrients counted. Kyra starts with no products.",
      "2. Your rates (optional). Open a crop under Crops & library. Each step of its feeding plan can have your product and your rate — in grams per plant, grams per m² or kg per hectare (mL and L for liquids). For every batch of that crop, Kyra then shows the amount for each step: your rate × the batch's plants, or × the ground it covers (plants × spacing, or the block's area).",
      "3. Record an application. On the Fertiliser page (or in Field mode on a phone, even without signal) choose the batch or block, the product and the total amount that went on. If it is one of the planned steps, choose it: the step is marked as applied on the batch's schedule and its task is ticked off. Pressing the button twice records it once.",
      "What Kyra works out: kilograms of N, P₂O₅ and K₂O in each application (product weight × the label analysis), and the rate per hectare over the area covered. Totals are shown per batch, per block and per product, for any dates you choose, and can be downloaded as CSV.",
      "Area: Kyra uses the batch's plants × spacing when those are filled in, otherwise the whole block's area. If only part was treated, open “Only part of the batch?” and type the area covered. With no area known, amounts and nutrients are still recorded, just without a per-hectare figure.",
      "“What your feeding plans call for” (on the Products page) adds up the next 90 days of planned steps per product — a buying list from your own rates. Steps without a rate, or batches without plants or area, are listed as not counted rather than guessed.",
      "Who can do what: owners and managers add products, set rates and remove wrong entries. Workers record applications. Viewers can only look.",
      "If a product's label changes (a different analysis), add it as a new product instead of editing the old one — editing changes the nutrient totals of applications already recorded with it.",
    ],
  },
  {
    id: "aquaponics",
    title: "Aquaponic feed: how to make it and how to use it",
    body: [
      "In aquaponics the fish feed the plants: fish waste turns into plant food in the water, with the help of bacteria in the filter. There are two kinds of “aquaponic fertiliser”: a liquid you make yourself from the fish solids, and a bought supplement that tops up what fish water lacks (usually iron, potassium and calcium). Everything below is general practice. Amounts always come from the product label and from testing your water.",
      "Rule one: whatever goes into the system must be safe for fish. Never add ordinary garden fertiliser, anything containing ammonium or copper, or pesticides. Only use products labelled safe for aquaponics or fish.",
      "Making your own liquid feed from fish solids — 1. Collect the solids that settle in the swirl filter or clarifier (the brown sludge), usually once or twice a week.",
      "2. Put them in a separate bucket or barrel with system water, roughly 1 part solids to 4–5 parts water.",
      "3. Bubble air through it with an air pump and air stone, day and night, for 2 to 3 weeks. Stir it every few days. With enough air it smells earthy, not rotten — a bad smell means it needs more air.",
      "4. Turn the air off and let it settle for a day. Pour off or siphon the clear brown liquid on top: that is the feed (often called mineralised fish waste). Put the leftover sludge back into the next batch or on the compost.",
      "5. Use it the same week. Water it onto soil beds and pots, or add it slowly to the aquaponic system's sump if the plants show they need more, then test the water the next day.",
      "Using a bought aquaponic supplement — 1. Test the water first: pH, ammonia, nitrite and nitrate (and iron if you have the kit). Most systems run at pH 6.8–7.0, a compromise between the fish, the plants and the bacteria.",
      "2. Look at the plants. Yellow new leaves with green veins usually mean iron is short; brown leaf edges and weak fruit, potassium; tip burn on lettuce, calcium.",
      "3. Measure the dose from the label for the volume of water in your system — not per plant. Dilute it in a bucket of system water first.",
      "4. Add it to the sump or the return line, not straight into the fish tank, and spread it over a few minutes.",
      "5. Test again after 24 hours. Add a little at a time rather than one big dose; it is easier to add more than to take it out.",
      "6. Keep the pH in range with fish-safe buffers (potassium and calcium carbonate or hydroxide, used carefully as the label says) — they also add the potassium and calcium the plants need.",
      "Recording it in Kyra — 1. Fertiliser → “Products & what to buy” → Add a product. Name it as on the bottle (or “Fish-solids feed, home-made”), type Liquid, the N, P₂O₅ and K₂O from the label (leave 0 for home-made feed you haven't had tested), its density if known, and iron or other nutrients under “Other nutrients”.",
      "2. Each time you add it, record an application on the Fertiliser page: choose the greenhouse or bed's block (or the batch), the product, the litres used and the method “Fertigation (in irrigation water)”. Add a note with your water test results.",
      "3. To get a reminder, add a repeating task (Tasks → Add a task, “Repeat this task”), e.g. “Test the water and add supplement if needed” every 7 days.",
      "The demo farm has a sample product, “Aquaponic nutrient supplement (sample)”, recorded three times on Greenhouse 1, so you can see how it looks.",
    ],
  },
  {
    id: "demo",
    title: "Trying Kyra with the demo",
    body: [
      "Double-click “Start Kyra Demo.bat” (or run npm run demo). The first time it creates a sample farm (about a minute), then opens http://127.0.0.1:3001/signin when it's ready.",
      "If the demo window shows a message instead, read it — it says what to do. Starting it twice just reopens the running demo.",
      "Sign in with demo@kyra.demo and password demo-farm-2026 (worker view: worker@kyra.demo, same password).",
      "The demo has its own database. Your real Kyra (Start Kyra.bat, port 3000) never sees demo data. Run npm run demo -- --reset to start the demo over.",
    ],
  },
  {
    id: "field",
    title: "Field mode for phones (works offline)",
    body: [
      "Open Field mode on a phone. It shows today's tasks, each batch's current stage with the owner's instructions, and quick forms for harvests and notes.",
      "With no signal you can still tick off tasks and record harvests, fertiliser applications and notes. They wait on the phone (the bar at the top says how many) and are sent automatically when there is signal again — or press Sync now.",
      "Each change is sent with its own code, so even if the phone sends it twice, it is only saved once.",
      "If the owner changed your role or removed you in the meantime, the change is not accepted and the phone tells you why.",
      "To open Field mode with no signal at all (e.g. after closing the browser), Kyra must be reached over HTTPS — see README. Add it to the home screen from the browser menu.",
      "Signing out removes the saved farm copy from the phone.",
    ],
  },
  {
    id: "planning",
    title: "Planning: timeline, overlaps and rotation",
    body: [
      "The Planning page shows each block as a row and each batch as a bar from its planting date to its “Block free from” date (a column on the Planting batches sheet). Leave that date empty for trees and perennials — their bar continues.",
      "Overlap warnings appear when two batches are in the same block at the same time. That can be fine (rows within a field) — it's a reminder to check.",
      "Rotation warnings appear when a crop of the same plant family goes back into a block too soon. Set the gap in Team & settings → Planning (0 = off), and fill in the Family column on the Crops sheet.",
      "“Find a free block” lists blocks that are free for the dates you give, and which fit your rotation rule, with the reasons.",
      "Kyra only points things out. It never moves or changes a batch.",
    ],
  },
  {
    id: "map",
    title: "Farm map and block areas",
    body: [
      "On the Farm map, pick a block, press “Draw on the map” and click each corner in order. Or walk to each corner with a phone and press “Add my GPS position”.",
      "You can also type the corner points (latitude, longitude per line) — for example from Google Maps or a GPS device.",
      "Kyra measures the area. Tick “Use the measured area” to update the block's area (used for yield per hectare).",
      "Download GeoJSON to back up or use the shapes in other mapping apps; Import GeoJSON matches shapes to blocks by name.",
      "Map pictures come from OpenStreetMap and need internet.",
    ],
  },
  {
    id: "weather",
    title: "Weather and alerts",
    body: [
      "Set the farm's location (Team & settings → Location). Kyra then shows a 10-day forecast from Open-Meteo.",
      "Alerts for frost, heat, heavy rain and strong wind appear on the Weather and Today pages, using thresholds you choose.",
      "Forecasts are refreshed at most once an hour. If the service can't be reached, Kyra shows the last forecast and says how old it is.",
    ],
  },
  {
    id: "money",
    title: "Sales and costs",
    body: [
      "Owners and managers record sales (what, how much, price per unit, customer, amount paid) and costs (category, amount, and optionally the batch or crop it was for). Workers don't see money.",
      "Type amounts the way you normally write them — 1.234,50 or 1234.50. The form shows how Kyra read the number before you save.",
      "“Still owed” shows unpaid sales. Open a sale to record a payment or print a receipt. Cancelled sales stay listed but don't count.",
      "Margin per crop = that crop's sales minus the costs you linked to it. Shared costs stay under “Not linked to a crop”; Kyra doesn't spread them by guesswork.",
      "Kyra is not accounting or tax software. Download CSV for your accountant.",
    ],
  },
  {
    id: "reports",
    title: "Reports and yield estimates",
    body: [
      "Reports show harvest by crop, yield per hectare by block (needs the block's area), tasks done on time, and — for owners/managers/viewers — money.",
      "Every report number is a total of what was recorded. Use Download CSV to open it in Excel.",
      "On a batch page, Kyra estimates the likely harvest from your own finished batches of the same crop (harvest per planted tree/plant × this batch's quantity), with the range seen in the past.",
      "It needs at least 3 finished batches with a planted quantity and harvests; otherwise it says “not enough history” instead of guessing. It doesn't know about weather or pests.",
    ],
  },
  {
    id: "photo",
    title: "Photo check",
    body: [
      "On the Assistant page, take or choose a photo of a plant that looks wrong, optionally pick the batch and say what worries you.",
      "Gemini describes what it sees, lists possible causes with how sure it is, and what to check next. It is not a diagnosis and never suggests chemicals or doses.",
      "Press “Send to the owner” to put the answer in the field log as a question. Photos are sent to Google to be answered and are not stored by Kyra. The owner can switch photo checks off in Team & settings.",
    ],
  },
  {
    id: "batch-edit",
    title: "Editing a batch",
    body: [
      "Open a batch (from Today, the Season plan or the Workbook) and press “Edit batch”. Change its crop, block, dates, spacing, quantity, watering and notes in one form.",
      "The summary beside the form updates as you type: day 0 (sowing), days in the nursery, harvest dates, how many plants fit the block, seeds needed, and the planned harvest and revenue. The small drawing shows a 2 m × 2 m patch at your spacing.",
      "“Use … (fills the block)” puts the number of plants that fit the block's area into Quantity.",
      "Saving uses the same checks as the Workbook, so a mistake or someone else's newer change is caught before anything is saved.",
    ],
  },
  {
    id: "phone",
    title: "Using Kyra on a phone",
    body: [
      "On a phone, the bar at the bottom has Today, Field mode, Tasks and the Field log. “More” opens the full menu.",
      "Field mode is made for working outside and keeps working without signal.",
    ],
  },
  {
    id: "backup",
    title: "Backups and keeping data safe",
    body: [
      "Download an Excel backup regularly from the Workbook or Team & settings page.",
      "Owners can also download a full backup (.json) from Team & settings → Your data. It contains everything: crops, stages, feeding plans, batches, tasks, harvests, field log, sales and costs.",
      "To restore it, go to Your farms → “Restore a farm from a backup”. It becomes a new farm (nothing existing is changed). This is also how to move a farm from this computer to an online Kyra.",
      "Whoever runs Kyra should also back up the database folder (see README, “Backups”).",
      "Kyra never adds sample or demo data to your farm.",
    ],
  },
];
