Screens for looking at the kit itself. They are not part of the guide.

### Customers

```tsx
import { navigate, Page, RecordTable } from "@inhouse/kit";

export default function Customers() {
  return (
    <Page title="Customers">
      <RecordTable table="customers" onOpen={(row) => navigate("customer", { id: row.id })} />
    </Page>
  );
}
```

### Shapes

```tsx
import { Button, Card, DonutChart, Grid, Levels, Page, Panel, Stat, useSql, WeekPlan } from "@inhouse/kit";

export default function Shapes() {
  const { rows: steps } = useSql("select status, count(*) as repairs from repairs group by status order by 2 desc");
  const { rows: hours } = useSql("select mechanic, sum(hours) as booked from bookings where starts >= ? group by mechanic", ["2020-01-01"]);
  return (
    <Page title="Shapes" actions={<Button icon="printer">Print</Button>}>
      <WeekPlan table="bookings" size="hours" />
      <Panel
        title="Two bikes are waiting for their owners"
        description="Send both a message before you start."
        action={<Button variant="primary">Write to them</Button>}
      />
      <Grid columns={2}>
        <Card title="Where the bikes are">
          <DonutChart data={steps} label="status" value="repairs" />
        </Card>
        <Card title="Hours booked">
          <Levels rows={hours} label="mechanic" value="booked" max={28} unit="h" />
        </Card>
      </Grid>
      <Grid columns={4}>
        <Stat label="Repairs" value={61} />
        <Stat label="Late" value={2} hint="Since Tuesday" tone="danger" />
        <Stat label="Ready" value={4} tone="success" hint="Two of them paid" />
        <Stat label="Taken" value="£4,217" onClick={() => {}} />
      </Grid>
      <Stat label="One on its own" value={12} hint="Without a panel" />
    </Page>
  );
}
```

### Gallery

```tsx
import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  Choice,
  DateInput,
  Dialog,
  Empty,
  Form,
  Grid,
  LineChart,
  BarChart,
  Menu,
  MoneyInput,
  Notice,
  Page,
  Progress,
  Section,
  Select,
  Stack,
  Tabs,
  TextArea,
  TextInput,
  toast,
  today,
  addDays,
  confirm,
} from "@inhouse/kit";

const tones = ["neutral", "blue", "green", "amber", "red", "violet", "teal", "orange", "pink"];

export default function Gallery() {
  const [open, setOpen] = useState(false);
  const days = Array.from({ length: 30 }, (_, i) => ({
    day: addDays(today(), i - 30),
    quoted: 320 + ((i * 97) % 260),
    invoiced: 180 + ((i * 53) % 190),
  }));
  return (
    <Page
      title="Gallery"
      description="Every component that the examples do not show."
      actions={
        <>
          <Menu
            label="More"
            items={[
              { label: "Duplicate", icon: "copy" },
              { label: "Archive", icon: "archive" },
              { label: "Delete", icon: "trash-2", danger: true, onClick: () => confirm("Delete this?") },
            ]}
          />
          <Button variant="primary" icon="plus" onClick={() => setOpen(true)}>
            New quote
          </Button>
        </>
      }
    >
      <Stack row>
        {tones.map((tone) => (
          <Badge key={tone} tone={tone}>
            {tone}
          </Badge>
        ))}
        {["Paid", "Overdue", "Draft", "Lunch", "Terrace"].map((t) => (
          <Badge key={t}>{t}</Badge>
        ))}
      </Stack>
      <Stack row>
        <Button variant="primary">Primary</Button>
        <Button>Secondary</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="danger" icon="trash-2">
          Danger
        </Button>
        <Button size="sm">Small</Button>
        <Button disabled>Disabled</Button>
        <Button loading>Saving</Button>
      </Stack>
      <Grid columns={2}>
        <Notice title="Two parts arrive tomorrow">The supplier confirmed this morning.</Notice>
        <Notice tone="success" title="Everything is paid" />
        <Notice tone="warning" title="Stock is low">
          Three brake pads left.
        </Notice>
        <Notice tone="danger" title="The invoice could not be sent" />
      </Grid>
      <Grid columns={2}>
        <Card title="Quoted and invoiced">
          <LineChart data={days} label="day" value={["quoted", "invoiced"]} format="money" />
        </Card>
        <Card title="Quoted">
          <LineChart data={days} label="day" value="quoted" format="money" />
        </Card>
        <Card title="Per mechanic">
          <BarChart
            data={[
              { name: "Ines", repairs: 34, returns: 3 },
              { name: "Tom", repairs: 21, returns: 5 },
              { name: "Priya", repairs: 28, returns: 1 },
            ]}
            label="name"
            value={["repairs", "returns"]}
          />
        </Card>
        <Card title="Most used parts">
          <BarChart
            data={[
              { part: "Shimano inner tube 700 x 25", used: 41 },
              { part: "Brake pads, resin", used: 33 },
              { part: "Chain, 9 speed", used: 18 },
              { part: "Handlebar tape", used: 9 },
              { part: "Cassette 11 to 32", used: 7 },
              { part: "Bottom bracket", used: 4 },
            ]}
            label="part"
            value="used"
          />
        </Card>
      </Grid>
      <Card title="This month">
        <Progress label="Repairs finished" value={18} max={25} hint="18 of 25" />
      </Card>
      <Tabs
        items={[
          {
            label: "Details",
            content: (
              <Card>
                <Form onSubmit={async (v) => toast(`Saved ${v.title}`)} submitLabel="Save quote">
                  <Grid columns={2}>
                    <TextInput name="title" label="Title" required />
                    <Select name="kind" label="Kind" options={["Repair", "Service"]} />
                    <MoneyInput name="amount" label="Amount" hint="Without tax" />
                    <DateInput name="until" label="Valid until" />
                  </Grid>
                  <Choice name="send" label="Send by" options={["Email", "Text", "Post"]} />
                  <TextArea name="note" label="Note" />
                </Form>
              </Card>
            ),
          },
          {
            label: "History",
            count: 3,
            content: (
              <Card>
                <Empty
                  icon="history"
                  title="No changes yet"
                  description="Changes to this quote show up here."
                />
              </Card>
            ),
          },
        ]}
      />
      <Section title="Plain HTML">
        <table>
          <thead>
            <tr>
              <th>Part</th>
              <th className="text-right">Stock</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Brake pads</td>
              <td className="text-right">12</td>
            </tr>
            <tr>
              <td>Chain</td>
              <td className="text-right">4</td>
            </tr>
          </tbody>
        </table>
        <div className="flex gap-2">
          <input placeholder="A plain input" />
          <button>A plain button</button>
        </div>
      </Section>
      <Dialog
        open={open}
        title="New quote"
        onClose={() => setOpen(false)}
        actions={
          <Button variant="primary" onClick={() => setOpen(false)}>
            Create
          </Button>
        }
      >
        <TextInput label="Title" />
      </Dialog>
    </Page>
  );
}
```
