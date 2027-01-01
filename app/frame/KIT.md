# The screen kit

A screen is one TSX file with a default export, drawn in a sandbox with the app's tables, colour, currency and language
set up. Light and dark, phone and desktop are handled by the components.

## Rules

- Import only from `"react"` and `"@inhouse/kit"`. Call hooks at the top of the component, before any `return`.
- No network, `fetch`, `localStorage`, cookies, external images or fonts. Everything worth keeping goes into tables.
- Use table, field and screen **ids**. Choice values are written exactly as in the table's options.
- Start with `RecordTable`, `Board`, `WeekPlan`, `CalendarView` or `RecordForm`. They already add, edit and check
  required fields, and the table searches, sorts, filters, deletes and exports too, so do not build those again.
- Every screen is one `<Page>` with at most one `variant="primary"` button. Sentence case, no emoji.
- **One screen, one strong view.** Ask what the person needs to see first, and give that most of the room: the week plan,
  the board, the route of today, the price. Below it at most two smaller parts. Never a grid of number cards with charts
  under it. The one or two numbers that matter go into a `Panel`, named in the business's words.
- Use a chart only when someone decides something with it, and then one, not three. Do not set colours of your own.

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
- `order: "due"`, or `"-due"` for descending. Screens update by themselves when rows change. Failed writes show a message.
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

Built from the table's definition. They take `where`, `defaults` (starting values for new rows), `formFields` (fields of
the add and edit form) and `onOpen(row)` (instead of the edit dialog).

```tsx
<RecordTable table fields?={["bike", "customer", { field: "due", label: "Ready by", render: (row) => relative(row.due) }]}
  order? filters?={["status"]} actions?={(row) => <Button size="sm">…</Button>} add? edit? remove? search? csv? title? empty? />
<Board table by="status" fields? order? sum?="price" renderCard?={(row) => …} />   // one column per option of a choice field
<WeekPlan table date="starts" by?="cleaner" title? fields? color?="service" size?="hours" />
  // A week of coloured blocks. by: one line for each person, place or machine (a choice or link field).
  // Without by: one line a day, with blocks as wide as their size. size is a number field and is added up.
<CalendarView table date="due" title? color?="status" view?="week" />                // a date or datetime field
<Levels table label? value="stock" min?="reorder_at" max? unit?="kg" order? limit? />
  // Bars for stock or hours booked. Under min turns yellow, over max red. Each a field, number or function. Or rows={…} from useSql
<RecordForm table id? fields? defaults? submitLabel? success? onSaved?={(row) => …} />  // without id it adds
<RecordDialog table id? open onClose={() => …} fields? defaults? title? onSaved? />
<RecordDetails table id fields? />                                                   // one row, read only
```

## Components

Every component also takes `className` and `style`. `icon` is a lucide name such as `"calendar-days"`.

```tsx
<Page title description? actions? width?="narrow">      <Section title? description? actions?>      <Card title? description? actions? onClick?>
<Grid columns={2}>   // 1 to 6, fewer on a phone         <Stack gap?="sm|md|lg">                     <Stack row justify?="between">
<Panel title? description? action?>…</Panel>   // the coloured panel. One to three <Stat> inside, or a short text. One a screen
<Stat label value hint? tone?="danger|warning|success" onClick? />   // goes inside a Panel
<Badge tone?="neutral|green|amber|red">{row.status}</Badge>   // picks its colour from the value, so leave tone out for choices
<List rows title={(row) => …} subtitle? lead? meta? onClick? empty? />   // lead is a time or date in front, meta is on the right
<Button variant?="primary|secondary|ghost|danger" icon? size?="sm" onClick={async () => …}>   // waits for the promise
<Menu label="More" items={[{ label, icon?, danger?, onClick }]} />
<Tabs items={[{ label, count?, content }]} />
<Dialog open title onClose actions?>…</Dialog>
<Notice tone?="info|success|warning|danger" title>…</Notice>    <Empty title description? icon? action? />
<Progress value max? label? />    <Loading />    <Icon name size? />
<BarChart data label="month" value="total" format?="money|number|percent" title horizontal? height? />
<LineChart … />   // same props. For several series: value={["quoted", "invoiced"]}
<DonutChart … />  // same props. Shares of a whole as one divided bar, at most seven parts
```

Inputs: `TextInput` `TextArea` `NumberInput` `MoneyInput` `DateInput` `DateTimeInput` `TimeInput` `Checkbox` `SearchInput`, and
`Select` and `Choice` (buttons side by side) with `options={["A", "B"]}` or `[{ value, label }]`, and `LinkInput table="customers"`.
All take `label`, `hint?`, `required?`, `placeholder?` and either `value` with `onChange={(value) => …}` (the **value**, not an
event; numbers are numbers) or, inside `<Form onSubmit={async (values) => …} submitLabel? success?>`, a `name`.

## Your own markup

Plain HTML elements work and already match. `<a href="tel:…">` and `<a href="mailto:…">` open the phone and mail app.
For layout these Tailwind classes exist, and **no others**:
- `flex` `inline-flex` `grid` `block` `hidden` `flex-row` `flex-col` `grid-cols-1…6` `col-span-1…6` `col-span-full`, also with `sm:` `md:` `lg:`.
  `flex-wrap` `flex-1` `shrink-0` `min-w-0` `items-*` `justify-*` `self-*`
- `gap` `p` `px` `py` `pt` `pr` `pb` `pl` `m` `mx` `my` `mt` `mr` `mb` `ml` `space-y` with `-0 1 2 3 4 5 6 8 10 12 16`, `mx-auto` `ml-auto`
- `w-full` `h-full` `max-w-xs…4xl` `w-` `h-` `min-h-` with `4 5 6 8 10 12 16 20 24 32 40 48 64`, `size-4…16`
- `text-xs sm base lg xl 2xl 3xl 4xl` `font-normal medium semibold bold` `font-display` (a big number or word) `text-left center right`
  `truncate` `line-clamp-2` `tabular-nums` `whitespace-nowrap` `whitespace-pre-wrap` `line-through`
- `text-ink` `text-muted` `text-accent-text` `text-danger` `text-warn` `text-success`, `bg-bg` `bg-surface` `bg-raised` `bg-accent` (with
  `text-accent-ink`) `bg-accent-soft` `bg-mark` `bg-danger-soft` `bg-warn-soft` `bg-success-soft`, also `hover:bg-…`
- `rounded-sm md lg full` `overflow-hidden` `overflow-x-auto` `relative` `absolute` `sticky` `inset-0` `cursor-pointer` `opacity-50` `sr-only`

Give a number at the start of a row a fixed width (`w-10 shrink-0`) so the text after it lines up. Make things clickable with
`<button>` or `List onClick`, never a plain `<div>`.
Anything else goes in `style={{ … }}`, with colours as `var(--ink)`, `var(--muted)`, `var(--surface)`, `var(--raised)`, `var(--accent)`, `var(--mark)`.
Text sizes fit desk and phone by themselves; change only the one thing that should be big. Separate things with space and
tone. Borders, shadows, gradients and uppercase labels are left out on purpose.

## Examples

### List
```tsx
import { Page, RecordTable } from "@inhouse/kit";
export default function Repairs() {
  return (
    <Page title="Repairs" description="Every bike, newest first.">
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

### Week plan
```tsx
import { Card, Levels, Page, WeekPlan } from "@inhouse/kit";
export default function Week() {
  return (
    <Page title="This week" description="Who is at the stand, and with what.">
      <WeekPlan table="bookings" date="starts" by="mechanic" title="customer" color="service" size="hours" />
      <Card title="Parts to order" description="Yellow is under the level we reorder at.">
        <Levels table="parts" value="stock" min="reorder_at" order="stock" limit={4} />
      </Card>
    </Page>
  );
}
```

### Calendar
```tsx
import { CalendarView, Page } from "@inhouse/kit";
export default function Bookings() {
  return <Page title="Bookings"><CalendarView table="bookings" date="starts" title="customer" color="service" /></Page>;
}
```

### Morning
```tsx
import { BarChart, Card, Grid, List, money, navigate, Page, Panel, relative, Stat, today, useRows, useSql } from "@inhouse/kit";
export default function Today() {
  const { rows } = useSql(
    `select sum(due < ?) as late, sum(status = 'Ready') as ready, sum(case when status = 'Ready' and paid = 0 then price end) as unpaid
     from repairs where status <> 'Collected'`, [today()]);
  const { rows: months } = useSql(
    `select strftime('%Y-%m', due) as month, sum(price) as taken from repairs
     where paid = 1 and due is not null group by month order by month desc limit 6`);
  const { rows: late } = useRows("repairs", { where: { status: { "!=": "Collected" }, due: { "<": today() } }, order: "due" });
  const t = rows[0] ?? {};
  return (
    <Page title="Today">
      <Panel>
        <Stat label="Promised and late" value={t.late ?? 0} hint={t.late ? "Call them before ten" : "Everyone is on time"} />
        <Stat label="Ready to collect" value={t.ready ?? 0} hint={`${money(t.unpaid ?? 0)} to collect`} />
      </Panel>
      <Grid columns={2}>
        <Card title="Call these customers">
          <List rows={late} lead={(r) => relative(r.due)} title={(r) => r.bike} meta={(r) => money(r.price)} empty="Nobody is waiting"
            onClick={(r) => navigate("customer", { id: r.customer })} />
        </Card>
        <Card title="Taken each month">
          <BarChart data={[...months].reverse()} label="month" value="taken" format="money" title="Taken each month" />
        </Card>
      </Grid>
    </Page>
  );
}
```

### Calculator
```tsx
import { useState } from "react";
import { addRow, Button, Card, Choice, Grid, LinkInput, List, money, NumberInput, Page, Panel, Stat, TextInput, toast } from "@inhouse/kit";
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
  }
  return (
    <Page title="Quote" description="Work out a price at the counter and check the bike in.">
      <Grid columns={2}>
        <Card title="The job">
          <Choice label="Service" options={Object.keys(SERVICES)} value={service} onChange={setService} />
          <NumberInput label="Extra work" unit="hours" min={0} step={0.5} value={hours} onChange={setHours} />
          <TextInput label="Bike" placeholder="Make and model" value={bike} onChange={setBike} />
          <LinkInput label="Customer" table="customers" value={customer} onChange={setCustomer} />
        </Card>
        <Panel>
          <Stat label="Price" value={money(total)} hint="Without parts" />
          <List rows={[[service, SERVICES[service]], ["Extra work", work]]} title={(r) => r[0]} meta={(r) => money(r[1])} />
          <Button variant="primary" disabled={!bike || !customer} onClick={save}>Check the bike in</Button>
        </Panel>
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
        <RecordForm table="enquiries" submitLabel="Send" success="Thank you. We will call you back within a day." />
      </Card>
    </Page>
  );
}
```
