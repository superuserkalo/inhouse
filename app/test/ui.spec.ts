import { type Browser, type BrowserContext, expect, type Page, test } from "@playwright/test";
import type { Blueprint, Methods, WorkspaceSummary } from "../shared/types.ts";

const list = (table: string, title: string) =>
  `import { Page, RecordTable } from "@inhouse/kit";\nexport default function S() { return <Page title="${title}"><RecordTable table="${table}" /></Page>; }`;
const form = `import { Page, RecordForm } from "@inhouse/kit";
export default function S() { return <Page title="Ask us"><RecordForm table="enquiries" submitLabel="Send" success="Thank you" /></Page>; }`;

const APP: Blueprint = {
  app: {
    name: "Speichenwerk",
    about: "A bike repair shop.",
    color: "#b3401e",
    currency: "EUR",
    locale: "en-GB",
    timezone: "Europe/Vienna",
  },
  tables: [
    {
      id: "repairs",
      name: "Repairs",
      singular: "Repair",
      access: "everyone",
      public: "none",
      fields: [{ id: "bike", name: "Bike", type: "text", required: true }],
    },
    {
      id: "enquiries",
      name: "Enquiries",
      singular: "Enquiry",
      access: "admins",
      public: "add",
      fields: [{ id: "name", name: "Name", type: "text", required: true }],
    },
  ],
  screens: [
    {
      id: "repairs",
      name: "Repairs",
      icon: "bike",
      access: "everyone",
      source: list("repairs", "All repairs"),
      compiled: "",
    },
    {
      id: "enquiries",
      name: "Enquiries",
      icon: "inbox",
      access: "admins",
      source: list("enquiries", "All enquiries"),
      compiled: "",
    },
    { id: "ask", name: "Ask us", icon: "message-square", access: "public", source: form, compiled: "" },
  ],
};

const post = <T>(page: Page, path: string, body: unknown): Promise<T> =>
  page.evaluate(
    async ([to, data]) => {
      const response = await fetch(to as string, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!response.ok) throw new Error(await response.text());
      return response.json();
    },
    [path, body],
  );

const call = <M extends keyof Methods>(page: Page, id: string, method: M, args: Methods[M]["args"]) =>
  post<Methods[M]["result"]>(page, `/api/w/${id}/call`, { method, args });

async function signUp(page: Page, name: string) {
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Email").fill(`${crypto.randomUUID()}@example.com`);
  await page.getByLabel("Choose a password").fill("a long password");
  await page.getByRole("button", { name: "Create account" }).click();
}

// One worker, one owner: the server limits how many accounts one address may create.
test.describe.configure({ mode: "default" });
let signedIn: Awaited<ReturnType<BrowserContext["storageState"]>>;

test.beforeAll(async ({ browser, baseURL }) => {
  const page = await (await browser.newContext({ baseURL })).newPage();
  await page.goto("/signup");
  await signUp(page, "Ines");
  await expect(page.getByRole("heading", { name: "Tell us about your business" })).toBeVisible({
    timeout: 20_000,
  });
  signedIn = await page.context().storageState();
});

/** A new business whose app is already live and holds one repair. */
async function owner(browser: Browser) {
  const page = await (await browser.newContext({ storageState: signedIn })).newPage();
  await page.goto("/new");
  const { id, slug } = await post<WorkspaceSummary>(page, "/api/workspaces", { name: "Speichenwerk" });
  await call(page, id, "app.import", { blueprint: APP });
  await call(page, id, "draft.apply", {});
  await post(page, `/api/w/${id}/data`, {
    target: "live",
    request: { op: "add", table: "repairs", values: { bike: "Canyon Endurace" } },
  });
  await page.goto(`/w/${id}`);
  return { page, id, slug, screen: page.frameLocator("iframe") };
}

test("a screen is changed in the draft and applied for the team", async ({ browser }) => {
  const { page, screen } = await owner(browser);
  await expect(screen.getByText("Canyon Endurace").first()).toBeVisible();

  await page.getByRole("button", { name: "Options for Repairs" }).click();
  await page.getByRole("menuitem", { name: "Name, icon and access" }).click();
  const edit = page.getByRole("dialog", { name: "Edit Repairs" });
  await edit.getByLabel("Name").fill("Workshop");
  await edit.getByLabel("Who can see it").selectOption("public");
  await edit.getByRole("button", { name: "Save to draft" }).click();
  await expect(page.getByRole("link", { name: "Workshop" })).toBeVisible();

  await page.getByText("Live", { exact: true }).click();
  await expect(page.getByRole("link", { name: "Repairs" })).toBeVisible();

  await page.getByRole("button", { name: /Review and apply/ }).click();
  const review = page.getByRole("dialog", { name: "Review and apply" });
  await expect(review.getByText("Anyone with the link can open Workshop.")).toBeVisible();
  await review.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("Version 2 is live for your team.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Workshop" })).toBeVisible();
});

test("menus work with the keyboard and give focus back", async ({ browser }) => {
  const { page } = await owner(browser);
  const options = page.getByRole("button", { name: "Options for Ask us" });
  await options.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Name, icon and access" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Move up" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("navigation", { name: "Speichenwerk" }).getByRole("link").nth(1)).toHaveText(
    "Ask us",
  );
  await expect(options).toBeFocused();
});

test("a member joins by link and only uses the app", async ({ browser }) => {
  const { page, id, screen } = await owner(browser);
  const { url } = await call(page, id, "members.invite", { role: "member" });

  const member = await (await browser.newContext()).newPage();
  await member.goto(new URL(url).pathname);
  await expect(member.getByRole("heading", { name: "Join Speichenwerk" })).toBeVisible();
  await signUp(member, "Tom");
  await expect(member).toHaveURL(new RegExp(`/a/${id}`), { timeout: 20_000 });
  await expect(member.frameLocator("iframe").getByText("Canyon Endurace").first()).toBeVisible();
  await expect(member.getByRole("link", { name: "Enquiries" })).toHaveCount(0);

  await member.goto(`/w/${id}/settings/team`);
  await expect(member).toHaveURL(new RegExp(`/a/${id}$`));

  await post(member, `/api/w/${id}/data`, {
    target: "live",
    request: { op: "add", table: "repairs", values: { bike: "Brompton" } },
  });
  await expect(screen.getByText("Brompton").first()).toBeVisible();
});

test("a visitor sends a public form", async ({ browser }) => {
  const { page, slug, screen } = await owner(browser);
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(`/p/${slug}`);
  const ask = visitor.frameLocator("iframe");
  await ask.getByLabel(/^Name/).fill("Anna Berger");
  await ask.getByRole("button", { name: "Send" }).click();
  await expect(ask.getByText("Thank you")).toBeVisible();

  await page.getByRole("link", { name: "Enquiries" }).click();
  await expect(screen.getByText("Anna Berger").first()).toBeVisible();
});

test("a routine gets a schedule in plain words", async ({ browser }) => {
  const { page, id } = await owner(browser);
  await page.goto(`/w/${id}/settings/routines`);
  await page.getByRole("button", { name: "Add a routine" }).click();
  const dialog = page.getByRole("dialog", { name: "New routine" });
  await dialog.getByLabel("Name").fill("Weekly list");
  await dialog.getByLabel("What to do each time").fill("List what is due.");
  await dialog.getByLabel("How often").selectOption("week");
  await dialog.getByLabel("Day").selectOption("3");
  await dialog.getByLabel("Time", { exact: true }).fill("08:30");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Every Wednesday at 08:30")).toBeVisible();
});
