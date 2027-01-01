import type { AppInfo, Row, Table, Value } from "@shared/types.ts";

/** A bicycle workshop, with dates around today so that the calendar and the charts always have something to show. */
export const app: AppInfo = {
  name: "Harbour Cycles",
  about: "A bicycle workshop by the harbour that repairs and services bikes for the neighbourhood.",
  color: "#0f5f8c",
  currency: "GBP",
  locale: "en-GB",
  timezone: "Europe/London",
};

export const tables: Table[] = [
  {
    id: "repairs",
    name: "Repairs",
    singular: "Repair",
    access: "everyone",
    public: "none",
    fields: [
      { id: "bike", name: "Bike", type: "text", required: true },
      { id: "customer", name: "Customer", type: "link", table: "customers", required: true },
      {
        id: "status",
        name: "Status",
        type: "choice",
        options: ["Checked in", "Waiting for parts", "In progress", "Ready", "Collected"],
        required: true,
      },
      { id: "due", name: "Due", type: "date" },
      { id: "price", name: "Price", type: "money" },
      { id: "mechanic", name: "Mechanic", type: "choice", options: ["Ines", "Tom", "Priya"] },
      { id: "paid", name: "Paid", type: "checkbox" },
      { id: "notes", name: "Notes", type: "longtext" },
    ],
  },
  {
    id: "customers",
    name: "Customers",
    singular: "Customer",
    access: "everyone",
    public: "none",
    fields: [
      { id: "name", name: "Name", type: "text", required: true },
      { id: "phone", name: "Phone", type: "phone" },
      { id: "email", name: "Email", type: "email" },
      { id: "regular", name: "Regular", type: "checkbox" },
      { id: "notes", name: "Notes", type: "longtext" },
    ],
  },
  {
    id: "bookings",
    name: "Bookings",
    singular: "Booking",
    access: "everyone",
    public: "none",
    fields: [
      { id: "customer", name: "Customer", type: "link", table: "customers", required: true },
      { id: "starts", name: "Starts", type: "datetime", required: true },
      {
        id: "service",
        name: "Service",
        type: "choice",
        options: ["Drop-off", "Bike fitting", "Service while you wait"],
      },
      { id: "mechanic", name: "Mechanic", type: "choice", options: ["Ines", "Tom", "Priya"] },
      { id: "hours", name: "Hours", type: "number" },
      { id: "notes", name: "Notes", type: "longtext" },
    ],
  },
  {
    id: "enquiries",
    name: "Enquiries",
    singular: "Enquiry",
    access: "everyone",
    public: "add",
    fields: [
      { id: "name", name: "Your name", type: "text", required: true },
      { id: "phone", name: "Phone", type: "phone" },
      { id: "email", name: "Email", type: "email", required: true },
      { id: "preferred_day", name: "Preferred day", type: "date" },
      { id: "message", name: "What is wrong with the bike?", type: "longtext", required: true },
    ],
  },
  {
    id: "parts",
    name: "Parts",
    singular: "Part",
    access: "everyone",
    public: "none",
    fields: [
      { id: "name", name: "Name", type: "text", required: true },
      { id: "stock", name: "In stock", type: "number" },
      { id: "reorder_at", name: "Reorder at", type: "number" },
    ],
  },
];

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

/** Every other working hour filled, and nobody works on Sunday. */
const workday = (i: number) => {
  let offset = i - 9;
  if (new Date(Date.now() + offset * 86_400_000).getUTCDay() === 0) offset += 1;
  return day(offset);
};

const people =
  "Amelia Hart,Ben Okafor,Carla Mendes,Dev Patel,Elsie Morgan,Farid Haddad,Grace Lindqvist,Hugo Steiner,Isla Byrne,Jonas Weber,Kira Novak,Liam O'Connor,Maya Fischer,Noor Rahman,Oscar Lund,Petra Kovac".split(
    ",",
  );
const bikes =
  "Brompton C Line,Trek Domane AL 2,Specialized Sirrus,Cube Nature Pro,Canyon Endurace 7,Giant Escape 3,Kona Dew,Ribble CGR,Surly Long Haul Trucker,VanMoof S3,Genesis Croix de Fer,Cannondale Quick 4,Boardman HYB 8.6,Raleigh Chopper,Tern GSD cargo bike,Orbea Gain".split(
    ",",
  );
const jobs = [
  "Rear wheel is out of true, two spokes gone.",
  "Full service before a charity ride.",
  "Brakes squeal in the wet.",
  "Gears slip on the smallest cog. Chain is worn, ask before changing the cassette.",
  null,
];
const pick = <T>(list: T[], index: number) => list[index % list.length] as T;

function make(prefix: string, count: number, values: (i: number) => Record<string, Value>): Row[] {
  return Array.from({ length: count }, (_, i) => {
    const stamp = new Date(Date.now() - i * 7_200_000).toISOString();
    return { id: `${prefix}${i + 1}`, created_at: stamp, updated_at: stamp, ...values(i) } as Row;
  });
}

export const seed = (): Record<string, Row[]> => ({
  customers: make("c", people.length, (i) => {
    const name = pick(people, i);
    return {
      name,
      phone: `020 7946 0${String(112 + i * 37).padStart(3, "0")}`,
      email: i % 5 === 3 ? null : `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`,
      regular: i % 3 === 0,
      notes: i % 4 === 0 ? "Prefers a call over email." : null,
    };
  }),
  repairs: [
    ...make("r", 15, (i) => ({
      bike: pick(bikes, i * 3),
      customer: `c${((i * 5) % people.length) + 1}`,
      status: pick(
        ["In progress", "Checked in", "Waiting for parts", "Ready", "In progress", "Checked in"],
        i,
      ),
      due: i === 9 ? null : day(i - 2),
      price: i === 5 ? null : pick([45, 118.5, 95, 62, 240, 38], i),
      mechanic: pick(["Ines", "Tom", "Priya", null], i),
      paid: i % 9 === 3,
      notes: pick(jobs, i),
    })),
    ...make("old", 46, (i) => ({
      bike: pick(bikes, i * 5 + 2),
      customer: `c${((i * 7) % people.length) + 1}`,
      status: "Collected",
      due: day(-5 - i * 3.6),
      price: pick([45, 95, 128, 60, 74.5, 210, 38], i * 3),
      mechanic: pick(["Ines", "Tom", "Priya"], i),
      paid: true,
      notes: pick(jobs, i + 2),
    })),
  ],
  bookings: make("b", 44, (i) => ({
    customer: `c${((i * 3) % people.length) + 1}`,
    starts: `${workday(Math.floor(i / 2))}T${pick(["09:00", "10:30", "13:15", "15:45"], i)}`,
    service: pick(["Drop-off", "Bike fitting", "Drop-off", "Service while you wait", "Drop-off"], i),
    mechanic: pick(["Ines", "Tom", "Priya", "Tom", "Ines"], i),
    hours: pick([1.5, 2, 1, 3], i),
    notes: null,
  })),
  parts: [
    ["Brake pads, resin", 6, 12],
    ["Chain, 9 speed", 9, 8],
    ["Inner tube 700 x 25", 14, 20],
    ["Handlebar tape", 17, 6],
    ["Cassette 11 to 32", 22, 5],
    ["Spokes, 292 mm", 140, 60],
  ].map(
    ([name, stock, reorder_at], i) =>
      ({ id: `p${i + 1}`, created_at: "", updated_at: "", name, stock, reorder_at }) as Row,
  ),
  enquiries: [],
});
