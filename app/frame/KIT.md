# The screen kit

A screen is one TSX file with a default export. It is drawn in a sandbox with the app's tables, colour,
currency and language already set up. Light and dark, phone and desktop are handled by the components.

## Rules

- Import only from `"react"` and `"@inhouse/kit"`.
- There is no network, no `fetch`, no `localStorage`, no cookies, no external images or fonts. Everything worth
  keeping goes into tables.
- Use table, field and screen **ids**. Choice values are written exactly as in the table's options.
- Start with `RecordTable`, `Board`, `CalendarView` or `RecordForm`. They already search, sort, filter, add, edit,
  delete, check required fields and export, so do not build those again. Write your own markup only for what they
  do not cover.
- Every screen is one `<Page>` with one `variant="primary"` button at most. Labels in sentence case, no emoji.
- Call hooks at the top of the component, before any `return`.

## Data

A row has `id`, `created_at`, `updated_at` and one key per field: text as text, `number` and `money` as numbers,
`checkbox` as `true` or `false`, `date` as `"2027-03-31"`, `datetime` as `"2027-03-31T14:30"` (local time of the business),
`link` as the **id** of the linked row. Empty fields are `null`.

```ts
useRows(table, { where?, search?, order?, limit? }) // { rows, total, loading, error, reload }, at most 1000 rows
useRow(table, id)            // { row, loading, error }; row is null while loading or when there is none
useSql(sql, params?)         // { rows, loading, error }, read only, for totals, groups and joins
useTable(table)              // { id, name, singular, fields: [{ id, name, type, options }] }
addRow(table, values)        // Promise of the new row
updateRow(table, id, values) // only the fields that change
removeRow(table, id)
```

- `where: { status: "Ready", due: { "<": today() }, mechanic: ["Ines", "Tom"] }`. Operators: `=`, `!=`, `>`, `>=`, `<`, `<=`,
  `contains`, `in`, `empty`, `not_empty`. `undefined` values are skipped, `null` means empty.
- `order: "due"`, or `"-due"` for descending.
- Screens update by themselves when rows change. Failed writes already show a message.
- SQL is SQLite. Tables and columns are named by id. Checkboxes are `1` or `0`. Pass values as `?` parameters, and
  today's date as `today()`, not `date('now')`. Example: `strftime('%Y-%m', due)` gives a month.

## Helpers

```ts
money(12.5)     // "£12.50", in the app's currency. money(v, { decimals: 0 }) leaves out the pence
number(1234.5)  // "1,234.5"
date("2027-03-31") // "31 Mar"       datetime(value) // "31 Mar, 14:30"       relative(value) // "in 3 days"
today() // "2027-03-31"              now() // "2027-03-31T14:30"              addDays(day, 7) // "2027-04-07"
navigate("customer", { id: row.id }) // opens another screen of the app
useParams()                          // { id: "…" }, what navigate passed along. Values are text or undefined
toast("Saved")                       // a short message
await confirm("Send all reminders?") // true or false
ask("Draft a reminder for …")        // puts text in the assistant's chat box
downloadCsv(rows, "repairs")
useMe()  // { name, role, isAdmin }   useApp() // { name, about, currency, locale, timezone }
```

## Whole features

One line each, built from the table's definition. All take `where`, `defaults` (starting values for new rows),
`formFields` (fields of the add and edit form) and `onOpen(row)` (instead of the edit dialog).

```tsx
<RecordTable table fields?={["bike", "customer", { field: "due", label: "Ready by", render: (row) => relative(row.due) }]}
  order? filters?={["status"]} actions?={(row) => <Button size="sm">…</Button>} add? edit? remove? search? csv? title? empty? />
<Board table by="status" fields? order? sum?="price" renderCard?={(row) => …} />   // one column per option of a choice field
<CalendarView table date="due" title? color?="status" view?="week" />                // a date or datetime field
<RecordForm table id? fields? defaults? submitLabel? success? onSaved?={(row) => …} />  // without id it adds
<RecordDialog table id? open onClose={() => …} fields? defaults? title? onSaved? />
<RecordDetails table id fields? />                                                   // one row, read only
```

## Components

Every component also takes `className` and `style`. `icon` is a lucide name such as `"calendar-days"`.

```tsx
<Page title description? actions? width?="narrow">      <Section title? description? actions?>      <Card title? description? actions? onClick?>
<Grid columns={2}>   // 1 to 6, fewer on a phone         <Stack gap?="sm|md|lg">                     <Stack row justify?="between">
<Stat label value hint? tone?="danger|warning|success" icon? onClick? />
<Badge tone?="neutral|blue|green|amber|red|violet|teal|orange|pink">{row.status}</Badge>   // picks its colour from the value
<List rows title={(row) => …} subtitle? meta? onClick? empty? />      // or render={(row) => …}
<Button variant?="primary|secondary|ghost|danger" icon? size?="sm" onClick={async () => …}>   // waits for the promise
<Menu label="More" items={[{ label, icon?, danger?, onClick }]} />
<Tabs items={[{ label, count?, content }]} />
<Dialog open title onClose actions?>…</Dialog>
<Notice tone?="info|success|warning|danger" title>…</Notice>    <Empty title description? icon? action? />
<Progress value max? label? />    <Loading />    <Icon name size? />
<BarChart data label="month" value="total" format?="money|number|percent" title horizontal? height? />
<LineChart … />   // same props. For several series: value={["quoted", "invoiced"]}
<DonutChart … />  // same props. Shares of a whole, at most seven parts
```

Inputs: `TextInput` `TextArea` `NumberInput` `MoneyInput` `DateInput` `DateTimeInput` `TimeInput` `Checkbox` `SearchInput`, and
`Select` and `Choice` (buttons side by side) with `options={["A", "B"]}` or `[{ value, label }]`, and `LinkInput table="customers"`.
All take `label`, `hint?`, `required?`, `placeholder?` and either `value` with `onChange={(value) => …}` (the **value**, not an
event; numbers are numbers) or, inside `<Form onSubmit={async (values) => …} submitLabel? success?>`, a `name`.

## Your own markup

Plain HTML elements work and already match. For layout these Tailwind classes exist, and **no others**:
- `flex` `inline-flex` `grid` `block` `hidden` `flex-row` `flex-col` `grid-cols-1…6` `col-span-1…6` `col-span-full`, also with `sm:` `md:` `lg:`.
  `flex-wrap` `flex-1` `shrink-0` `min-w-0` `items-*` `justify-*` `self-*`
- `gap` `p` `px` `py` `pt` `pr` `pb` `pl` `m` `mx` `my` `mt` `mr` `mb` `ml` `space-y` with `-0 1 2 3 4 5 6 8 10 12 16`, `mx-auto` `ml-auto`
- `w-full` `h-full` `max-w-xs…4xl` `w-` `h-` `min-h-` with `4 5 6 8 10 12 16 20 24 32 40 48 64`, `size-4…16`
- `text-xs sm base lg xl 2xl 3xl 4xl` `font-normal medium semibold bold` `text-left center right` `truncate` `line-clamp-2` `tabular-nums`
  `whitespace-nowrap` `whitespace-pre-wrap` `line-through`
- `text-ink` `text-muted` `text-accent-text` `text-danger` `text-warn` `text-success`, `bg-bg` `bg-surface` `bg-raised` `bg-accent` (with
  `text-accent-ink`) `bg-accent-soft` `bg-danger-soft` `bg-warn-soft` `bg-success-soft`, also `hover:bg-…`
- `rounded-sm md lg full` `overflow-hidden` `overflow-x-auto` `relative` `absolute` `sticky` `inset-0` `cursor-pointer` `opacity-50` `sr-only`

Anything else goes in `style={{ … }}`, with colours as `var(--ink)`, `var(--muted)`, `var(--surface)`, `var(--raised)`, `var(--accent)`.
Separate things with space and tone. Borders, shadows, gradients and uppercase labels are left out on purpose.

## Examples

### List
```tsx
import { Page, RecordTable } from "@inhouse/kit";
export default function Repairs() {
  return (
    <Page title="Repairs" description="Every bike we have worked on, newest first.">
      <RecordTable table="repairs" fields={["bike", "customer", "status", "due", "price", "paid"]} order="-due" />
    </Page>
  );
}
```

### Board
```tsx
import { Board, Page } from "@inhouse/kit";
export default function Workshop() {
  return (
    <Page title="Workshop" description="Where every bike is right now.">
      <Board table="repairs" by="status" fields={["customer", "due", "price"]} order="due" sum="price" />
    </Page>
  );
}
```

### Calendar
```tsx
import { CalendarView, Page } from "@inhouse/kit";
export default function Bookings() {
  return (
    <Page title="Bookings">
      <CalendarView table="bookings" date="starts" title="customer" color="service" />
    </Page>
  );
}
```

### Dashboard
```tsx
import { BarChart, Card, date, DonutChart, Grid, List, money, navigate, Page, Stat, today, useRows, useSql } from "@inhouse/kit";
export default function Overview() {
  const { rows: totals } = useSql(
    `select count(*) as open, sum(due < ?) as late, sum(status = 'Ready') as ready, sum(case when paid = 0 then price end) as unpaid
     from repairs where status <> 'Collected'`, [today()]);
  const { rows: months } = useSql(
    `select strftime('%Y-%m', due) as month, sum(price) as total from repairs
     where paid = 1 and due is not null group by month order by month`);
  const { rows: steps } = useSql("select status, count(*) as repairs from repairs where status <> 'Collected' group by status");
  const { rows: next, loading } = useRows("repairs", { where: { status: { "!=": "Collected" } }, order: "due", limit: 5 });
  const t = totals[0] ?? {};
  return (
    <Page title="Overview">
      <Grid columns={4}>
        <Stat label="In the workshop" value={t.open ?? 0} />
        <Stat label="Late" value={t.late ?? 0} hint={t.late ? "Call these customers today" : "All on time"} tone={t.late ? "danger" : "success"} />
        <Stat label="Ready to collect" value={t.ready ?? 0} />
        <Stat label="Not paid yet" value={money(t.unpaid ?? 0)} />
      </Grid>
      <Grid columns={2}>
        <Card title="Paid repairs by month">
          <BarChart data={months} label="month" value="total" format="money" title="Paid repairs by month" />
        </Card>
        <Card title="Where the bikes are">
          <DonutChart data={steps} label="status" value="repairs" title="Repairs by status" />
        </Card>
      </Grid>
      <Card title="Due next">
        <List rows={next} loading={loading} title={(r) => r.bike} subtitle={(r) => r.status} meta={(r) => date(r.due)}
          onClick={() => navigate("repairs")} empty="Nothing is waiting" />
      </Card>
    </Page>
  );
}
```

### Calculator
```tsx
import { useState } from "react";
import { addRow, Button, Card, Choice, Grid, LinkInput, money, NumberInput, Page, Stack, TextInput, toast } from "@inhouse/kit";

const SERVICES = { "Basic service": 45, "Full service": 95, "Brake overhaul": 60 };

export default function Quote() {
  const [service, setService] = useState("Basic service");
  const [hours, setHours] = useState(1);
  const [customer, setCustomer] = useState(null);
  const [bike, setBike] = useState("");
  const work = (hours ?? 0) * 38;
  const total = SERVICES[service] + work;
  async function save() {
    await addRow("repairs", { bike, customer, price: total, status: "Checked in", notes: `${service}, ${hours ?? 0} h extra work` });
    toast("Repair added");
    setBike("");
    setCustomer(null);
  }
  return (
    <Page title="Quote" description="Work out a price at the counter and check the bike in.">
      <Grid columns={2} gap="lg" className="items-start">
        <Card title="The job">
          <Choice label="Service" options={Object.keys(SERVICES)} value={service} onChange={setService} />
          <NumberInput label="Extra work" unit="hours" min={0} step={0.5} value={hours} onChange={setHours} />
          <TextInput label="Bike" placeholder="Make and model" value={bike} onChange={setBike} />
          <LinkInput label="Customer" table="customers" value={customer} onChange={setCustomer} />
        </Card>
        <Card title="Price">
          <Stack row justify="between"><span>{service}</span><span className="tabular-nums">{money(SERVICES[service])}</span></Stack>
          <Stack row justify="between"><span>Extra work</span><span className="tabular-nums">{money(work)}</span></Stack>
          <div className="text-3xl font-semibold">{money(total)}</div>
          <Button variant="primary" disabled={!bike || !customer} onClick={save}>Check the bike in</Button>
        </Card>
      </Grid>
    </Page>
  );
}
```

### One record
```tsx
import { Button, Card, Empty, navigate, Page, RecordDetails, RecordTable, useParams, useRow } from "@inhouse/kit";
export default function Customer() {
  const { id } = useParams();
  const { row, loading } = useRow("customers", id);
  const all = <Button icon="arrow-left" onClick={() => navigate("customers")}>All customers</Button>;
  if (!loading && !row) return <Empty title="Choose a customer" action={all} />;
  return (
    <Page title={row?.name} actions={all}>
      <Card><RecordDetails table="customers" id={id} fields={["phone", "email", "regular", "notes"]} /></Card>
      <RecordTable table="repairs" title="Repairs" where={{ customer: id }} fields={["bike", "status", "due", "price"]} order="-due" />
    </Page>
  );
}
```

### Public form
```tsx
import { Card, Page, RecordForm } from "@inhouse/kit";
export default function Enquiry() {
  return (
    <Page width="narrow" title="Ask about a repair" description="Tell us what is wrong and we will call you back within a day.">
      <Card>
        <RecordForm table="enquiries" fields={["name", "phone", "email", "preferred_day", "message"]} submitLabel="Send"
          success="Thank you. We will call you back within a day." />
      </Card>
    </Page>
  );
}
```
