import { expect, type FrameLocator, type Page, test } from "@playwright/test";
import type { Harness } from "../frame/dev/main.ts";

declare global {
  interface Window {
    harness: Harness;
  }
}

const EXAMPLES: Record<string, string> = {
  repairs: "Repairs",
  workshop: "Workshop",
  bookings: "Bookings",
  week: "This week",
  overview: "Today",
  quote: "Quote",
  customer: "Amelia Hart",
  enquiry: "Ask about a repair",
};

const ready = (page: Page) =>
  page.waitForFunction(() => window.harness?.log.some((m) => m.type === "ready"), null, { timeout: 8000 });

const errors = (page: Page) =>
  page.evaluate(() =>
    window.harness.log.filter((m) => m.type === "error").map((m) => (m as { message: string }).message),
  );

async function open(page: Page, query: string): Promise<FrameLocator> {
  await page.goto(`/?bare=1&screen=${query}`);
  await ready(page);
  return page.frameLocator("iframe");
}

/** Runs a screen of our own and returns what the frame reported. */
async function run(page: Page, source: string) {
  await open(page, "repairs");
  await page.evaluate((code) => {
    window.harness.log.length = 0;
    window.harness.run(code);
  }, source);
  await ready(page);
  return page.frameLocator("iframe");
}

const rows = (page: Page, table: string) => page.evaluate((id) => window.harness.rows[id] ?? [], table);

test.describe("examples in the guide", () => {
  for (const [id, title] of Object.entries(EXAMPLES))
    for (const size of [
      { width: 1100, height: 800 },
      { width: 390, height: 844 },
    ])
      test(`${id} at ${size.width}`, async ({ page }) => {
        const consoleErrors: string[] = [];
        page.on("pageerror", (error) => consoleErrors.push(error.message));
        await page.setViewportSize(size);
        const frame = await open(page, id);
        await expect(frame.getByRole("heading", { level: 1, name: title })).toBeVisible();
        expect(await errors(page)).toEqual([]);
        expect(consoleErrors).toEqual([]);
        const text = await page.evaluate(
          () => (window.harness.log.find((m) => m.type === "ready") as { text: string }).text,
        );
        expect(text).toContain(title);
        expect(text.length).toBeLessThanOrEqual(1501);
        const wide = await frame.locator("html").evaluate((html) => html.scrollWidth > html.clientWidth);
        expect(wide, "scrolls sideways").toBe(false);
      });
});

test("adds, edits and deletes through RecordTable", async ({ page }) => {
  const frame = await open(page, "repairs");
  const dialog = frame.getByRole("dialog");

  await frame.getByRole("button", { name: "Add repair" }).click();
  await dialog.getByRole("button", { name: "Add repair" }).click();
  await expect(dialog.getByText("Bike is required.")).toBeVisible();
  await expect(dialog.getByLabel("Bike")).toBeFocused();

  await dialog.getByLabel("Bike").fill("Peugeot PX10");
  await dialog.getByRole("combobox", { name: "Customer" }).fill("carla");
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("combobox", { name: "Customer" })).toHaveValue("Carla Mendes");
  await dialog.getByLabel("Status").selectOption("Ready");
  await dialog.getByLabel("Price").fill("72,50");
  await dialog.getByRole("button", { name: "Add repair" }).click();
  await expect(dialog).toBeHidden();
  const added = (await rows(page, "repairs")).find((r) => r.bike === "Peugeot PX10");
  expect(added).toMatchObject({ customer: "c3", status: "Ready", price: 72.5, paid: false });

  await frame.getByRole("searchbox").fill("carla px10");
  await expect(frame.getByRole("row")).toHaveCount(2);
  await frame.getByRole("checkbox", { name: "Paid: Peugeot PX10" }).check();
  await expect
    .poll(async () => (await rows(page, "repairs")).find((r) => r.id === added?.id)?.paid)
    .toBe(true);
  await frame.getByRole("button", { name: /^Status: Ready/ }).click();
  await frame.getByRole("menuitemradio", { name: "Collected" }).click();
  await expect
    .poll(async () => (await rows(page, "repairs")).find((r) => r.id === added?.id)?.status)
    .toBe("Collected");

  await frame.getByRole("button", { name: "Peugeot PX10" }).click();
  await dialog.getByLabel("Bike").fill("Peugeot PX10 (1972)");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(frame.getByRole("button", { name: "Peugeot PX10 (1972)" })).toBeVisible();

  await frame.getByRole("button", { name: "Peugeot PX10 (1972)" }).click();
  await dialog.getByRole("button", { name: "Delete" }).click();
  await frame.getByRole("button", { name: "Delete repair" }).click();
  await expect(frame.getByText("No repairs match")).toBeVisible();
  expect((await rows(page, "repairs")).some((r) => r.id === added?.id)).toBe(false);
  expect(await errors(page)).toEqual([]);
});

test("adds a linked row from the picker", async ({ page }) => {
  const frame = await open(page, "quote");
  await frame.getByLabel("Bike").fill("Moulton TSR");
  await frame.getByRole("combobox", { name: "Customer" }).fill("Zadie Quinn");
  await frame.getByRole("option", { name: /Add .*Zadie Quinn/ }).click();
  await expect(frame.getByRole("combobox", { name: "Customer" })).toHaveValue("Zadie Quinn");
  await frame.getByRole("button", { name: "Check the bike in" }).click();
  await expect(frame.getByText("Repair added")).toBeVisible();
  const customer = (await rows(page, "customers")).find((r) => r.name === "Zadie Quinn");
  expect((await rows(page, "repairs"))[0]).toMatchObject({
    bike: "Moulton TSR",
    customer: customer?.id,
    price: 83,
  });
});

test("filters, sorts and pages", async ({ page }) => {
  const frame = await open(page, "repairs");
  await expect(frame.getByText("1–25 of 61")).toBeVisible();
  await frame.getByRole("button", { name: "Next page" }).click();
  await expect(frame.getByText("26–50 of 61")).toBeVisible();
  await frame.getByRole("button", { name: "Filter by status" }).click();
  await frame.getByRole("menuitemcheckbox", { name: "Ready" }).click();
  await page.keyboard.press("Escape");
  await expect(frame.getByRole("row")).toHaveCount(3);
  await frame.getByRole("button", { name: /^Filter by status/ }).click();
  await frame.getByRole("menuitemcheckbox", { name: "All" }).click();
  await page.keyboard.press("Escape");
  await frame.getByRole("table").getByRole("button", { name: "Customer" }).click();
  await expect(frame.getByRole("row").nth(1)).toContainText("Amelia Hart");
  await expect(frame.getByRole("columnheader", { name: "Customer" })).toHaveAttribute(
    "aria-sort",
    "ascending",
  );
});

test("asks the server when there are too many rows to load", async ({ page }) => {
  const frame = await open(page, "customers");
  await page.evaluate(() => {
    const stamp = new Date().toISOString();
    for (let i = 0; i < 1300; i++)
      window.harness.rows.customers?.push({
        id: `many${i}`,
        created_at: stamp,
        updated_at: stamp,
        name: `Person ${i}`,
        regular: false,
      });
    window.harness.go("customers");
  });
  await expect(frame.getByText("1–25 of 1,316")).toBeVisible();
  await frame.getByRole("searchbox").fill("person 1299");
  await expect(frame.getByRole("row")).toHaveCount(2);
  await expect(frame.getByRole("button", { name: "Person 1299" })).toBeVisible();
  await frame.getByRole("searchbox").fill("");
  await frame.getByRole("table").getByRole("button", { name: "Name" }).click();
  await expect(frame.getByRole("row").nth(1)).toContainText("Amelia Hart");
  await frame.getByRole("button", { name: "Next page" }).click();
  await expect(frame.getByText("26–50 of 1,316")).toBeVisible();

  // A repair pointing at a customer beyond the first thousand still shows the name.
  await page.evaluate(() => {
    const repair = window.harness.rows.repairs?.find((r) => r.id === "r13");
    if (repair) repair.customer = "many1298";
    window.harness.go("repairs");
  });
  await expect(frame.getByText("Person 1298")).toBeVisible();
});

test.describe("board", () => {
  const status = async (page: Page, id: string) =>
    (await rows(page, "repairs")).find((r) => r.id === id)?.status;

  test("moves a card with the keyboard and keeps focus on it", async ({ page }) => {
    const frame = await open(page, "workshop");
    const card = frame.locator('[data-card="r2"]');
    await card.focus();
    await page.keyboard.press("Shift+ArrowRight");
    await expect.poll(() => status(page, "r2")).toBe("Waiting for parts");
    await expect(
      frame.getByRole("region", { name: "Waiting for parts" }).locator('[data-card="r2"]'),
    ).toBeFocused();
  });

  test("moves a card from its menu", async ({ page }) => {
    const frame = await open(page, "workshop");
    await frame.getByRole("button", { name: "Move Cube Nature Pro" }).first().press("Enter");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect.poll(() => status(page, "r2")).toBe("Ready");
  });

  test("moves a card by dragging, without opening it", async ({ page }) => {
    const frame = await open(page, "workshop");
    const from = await frame.locator('[data-card="r2"]').boundingBox();
    const to = await frame.getByRole("region", { name: "Ready" }).boundingBox();
    if (!from || !to) throw new Error("The board is not visible.");
    await page.mouse.move(from.x + 30, from.y + 30);
    await page.mouse.down();
    await page.mouse.move(to.x + 60, to.y + 120, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => status(page, "r2")).toBe("Ready");
    await expect(frame.getByRole("dialog")).toHaveCount(0);
  });
});

test("adds a booking on the chosen day of the calendar", async ({ page }) => {
  const frame = await open(page, "bookings");
  const before = (await rows(page, "bookings")).length;
  const day = frame.getByRole("button", { name: /^Add booking on / }).nth(10);
  await day.click();
  const dialog = frame.getByRole("dialog");
  await expect(dialog.getByLabel("Starts")).toHaveValue(/T09:00$/);
  await dialog.getByRole("combobox", { name: "Customer" }).fill("noor");
  await page.keyboard.press("Enter");
  await dialog.getByRole("button", { name: "Add booking" }).click();
  await expect(dialog).toBeHidden();
  expect((await rows(page, "bookings")).length).toBe(before + 1);
});

test("plans a booking for a person on a day", async ({ page }) => {
  const frame = await open(page, "week");
  const before = (await rows(page, "bookings")).length;
  await frame
    .getByRole("button", { name: /^Add booking on .*, Priya$/ })
    .first()
    .click();
  const dialog = frame.getByRole("dialog");
  await expect(dialog.getByLabel("Mechanic")).toHaveValue("Priya");
  await dialog.getByRole("combobox", { name: "Customer" }).fill("noor");
  await page.keyboard.press("Enter");
  await dialog.getByRole("button", { name: "Add booking" }).click();
  await expect(dialog).toBeHidden();
  expect((await rows(page, "bookings")).length).toBe(before + 1);
  await frame.getByRole("button", { name: /^Brake pads/ }).click();
  await expect(dialog.getByLabel("In stock")).toHaveValue("6");
});

test("a phone number and an email address are handed to the page", async ({ page }) => {
  const frame = await open(page, "customer");
  await frame.getByRole("link", { name: "020 7946 0112" }).click();
  await frame.getByRole("link", { name: "amelia.hart@example.com" }).click();
  const opened = await page.evaluate(() => window.harness.log.filter((m) => m.type === "open"));
  expect(opened).toEqual([
    { type: "open", href: "tel:02079460112" },
    { type: "open", href: "mailto:amelia.hart@example.com" },
  ]);
});

test("a visitor can send the public form and nothing else", async ({ page }) => {
  const frame = await open(page, "enquiry&role=public");
  await frame.getByLabel("Your name").fill("Rosa");
  await frame.getByLabel("Email").fill("rosa");
  await frame.getByLabel("What is wrong with the bike?").fill("The chain falls off.");
  await frame.getByRole("button", { name: "Send" }).click();
  await expect(frame.getByText("This does not look like an email address.")).toBeVisible();
  await frame.getByLabel("Email").fill("rosa@example.com");
  await frame.getByRole("button", { name: "Send" }).click();
  await expect(frame.getByText("Thank you. We will call you back within a day.")).toBeVisible();
  expect(await rows(page, "enquiries")).toHaveLength(1);
});

test.describe("mistakes in a screen", () => {
  test("a crash is reported with its line, and the person sees what to do", async ({ page }) => {
    const frame = await run(
      page,
      `import { Page } from "@inhouse/kit";
       export default function Broken() {
         const job = undefined;
         return <Page title="Broken">{job.name}</Page>;
       }`,
    );
    await expect(frame.getByText("has a problem and cannot be shown")).toBeVisible();
    const [message] = await errors(page);
    expect(message).toContain("TypeError");
    expect(message).toContain("Line 4:");
    expect(message).toContain("job.name");
    expect(message).toContain("In <Broken>");
    await frame.getByRole("button", { name: "Ask the assistant to fix it" }).click();
    expect(await page.evaluate(() => window.harness.log.some((m) => m.type === "ask"))).toBe(true);
  });

  const cases: [name: string, source: string, expected: RegExp][] = [
    [
      "an unknown import",
      `import { DataGridd } from "@inhouse/kit"; export default () => <DataGridd />`,
      /"DataGridd" is not in @inhouse\/kit/,
    ],
    [
      "an unknown table",
      `import { RecordTable } from "@inhouse/kit"; export default () => <RecordTable table="jobs" />`,
      /no table "jobs". Tables: repairs, customers, bookings, enquiries/,
    ],
    [
      "an unknown field",
      `import { RecordTable } from "@inhouse/kit"; export default () => <RecordTable table="repairs" fields={["colour"]} />`,
      /no field "colour". Fields: bike, customer, status/,
    ],
    [
      "bad SQL",
      `import { useSql, Page } from "@inhouse/kit"; export default () => { const { error } = useSql("select nope from repairs"); return <Page title="x">{error}</Page> }`,
      /useSql failed: .*no such column: nope[\s\S]*SQL: select nope/,
    ],
    [
      "an object as text",
      `import { Page } from "@inhouse/kit"; export default () => <Page title="x">{{ a: 1 }}</Page>`,
      /An object was used as text/,
    ],
    ["a missing default export", `export const a = 1`, /needs a default export/],
    [
      "a confirm nobody waits for",
      `import { confirm, removeRow } from "@inhouse/kit"; export default () => <button onClick={() => { if (confirm("Delete?")) removeRow("repairs", "r1") }}>x</button>`,
      /confirm\(\) returns a promise/,
    ],
    [
      "the browser's confirm",
      `import { useEffect } from "react"; export default () => { useEffect(() => { if (confirm("Delete?")) throw new Error("went on") }, []); return <p>ok</p> }`,
      /^confirm\("Delete\?"\) does not work in a screen/,
    ],
    [
      "browser storage",
      `export default () => <p>{localStorage.getItem("a")}</p>`,
      /Screens have no localStorage/,
    ],
    [
      "an error after a click",
      `import { useEffect } from "react"; export default () => { useEffect(() => { setTimeout(() => { throw new Error("late trouble") }, 20) }, []); return <p>ok</p> }`,
      /late trouble/,
    ],
    [
      "an unhandled rejection",
      `import { useEffect } from "react"; export default () => { useEffect(() => { Promise.reject(new Error("lost promise")) }, []); return <p>ok</p> }`,
      /lost promise/,
    ],
  ];
  for (const [name, source, expected] of cases)
    test(`${name} is explained`, async ({ page }) => {
      await run(page, source);
      await expect.poll(async () => (await errors(page)).join("\n")).toMatch(expected);
    });

  test("habits from elsewhere still work", async ({ page }) => {
    const frame = await run(
      page,
      `export default function Loose() {
         const [name, setName] = useState("");
         const { rows } = useRows("Repairs", { where: [{ field: "Status", op: "==", value: "ready" }], order: { field: "due", direction: "desc" }, limit: "5" });
         return (
           <Page title="Loose" sparkle>
             <TextInput label="Name" value={name} onChange={(e) => setName(e.target.value)} />
             <p>Hello {name}, {rows.length} ready</p>
             <Stat label="Price" value={money("1234.5")} />
             <a href="/customers">Customers</a>
             <form><button type="submit">Plain submit</button></form>
           </Page>
         );
       }`,
    );
    await frame.getByLabel("Name").fill("Sam");
    await expect(frame.getByText("Hello Sam, 2 ready")).toBeVisible();
    await expect(frame.getByText("£1,234.50")).toBeVisible();
    await frame.getByRole("button", { name: "Plain submit" }).click();
    await expect(frame.getByRole("heading", { name: "Loose" })).toBeVisible();
    expect(await errors(page)).toEqual([]);
    await frame.getByRole("link", { name: "Customers" }).click();
    await expect(frame.getByRole("heading", { level: 1, name: "Customers" })).toBeVisible();
  });
});

test("a failed write tells the person and is not a crash", async ({ page }) => {
  const frame = await run(
    page,
    `import { Button, Page, updateRow } from "@inhouse/kit";
     export default () => <Page title="x"><Button onClick={async () => { await updateRow("repairs", "gone", { paid: true }) }}>Save</Button></Page>`,
  );
  await frame.getByRole("button", { name: "Save" }).click();
  await expect(frame.getByText("This repair no longer exists.")).toBeVisible();
  expect(await errors(page)).toEqual([]);
});

test("shows changes made elsewhere without a loading state", async ({ page }) => {
  const frame = await open(page, "repairs");
  await frame.locator("html").evaluate((html) => {
    const seen = new MutationObserver(() => {
      if (html.querySelector("[role=status][aria-label=Loading]")) html.dataset.flashed = "yes";
    });
    seen.observe(html, { childList: true, subtree: true });
  });
  await page.evaluate(() => {
    const row = window.harness.rows.repairs?.find((r) => r.id === "r13");
    if (row) row.bike = "Changed elsewhere";
    window.harness.post({ type: "changed", tables: ["repairs"] });
  });
  await expect(frame.getByRole("button", { name: "Changed elsewhere" })).toBeVisible();
  await expect(frame.locator("html")).not.toHaveAttribute("data-flashed", "yes");
});

test("follows the theme and opens another screen from scratch", async ({ page }) => {
  const frame = await open(page, "customers");
  await page.evaluate(() => window.harness.post({ type: "theme", dark: true }));
  await expect(frame.locator("html")).toHaveAttribute("data-theme", "dark");
  await frame.getByRole("button", { name: "Ben Okafor" }).click();
  await expect(frame.getByRole("heading", { level: 1, name: "Ben Okafor" })).toBeVisible();
  await expect(frame.locator("html")).toHaveAttribute("data-theme", "light");
});
