import type { IconName } from "./icons";

/** One line of the chat: [when or who, text]. */
type Line = ["day" | "you" | "app", string];

export interface Business {
  id: "bike-shop" | "bakery" | "florist" | "cleaning" | "surf-school" | "moving";
  /** The changing second line of the headline. */
  word: string;
  app: string;
  initials: string;
  /** The app’s screens. The first one is open, the first three are named in the chat. */
  screens: [string, IconName][];
  chat: Line[];
  /** What the picture shows, for people who cannot see it. */
  alt: string;
  /** Size of the cut-out picture, with the room for its shadow. */
  object: [width: number, height: number];
}

export const BUSINESSES: Business[] = [
  {
    id: "bike-shop",
    word: "one bike shop",
    app: "Flat Fix",
    initials: "FF",
    screens: [
      ["Waiting", "clock"],
      ["Parts", "box"],
      ["Pickups", "check"],
      ["Quotes", "table"],
      ["Customers", "people"],
      ["Workshop", "home"],
    ],
    chat: [
      ["day", "Monday"],
      ["you", "Which bikes are stuck?"],
      ["app", "Five. Three of them are waiting for the same brake order."],
      ["day", "Yesterday"],
      ["you", "Mrs Okafor called twice. How long have we had her bike?"],
      ["app", "Nine days. It needs brake pads, they come on Thursday."],
      ["day", "Today"],
      ["you", "That’s embarrassing. Put the longest wait at the top."],
      ["app", "Done. Should anything over a week turn red?"],
      ["you", "Yes. Big numbers, I read this from across the shop."],
      ["app", "Here’s Flat Fix."],
    ],
    alt: "An open red toolbox next to the app Inhouse made for a bike shop. In the chat, the owner asks for the bikes that wait longest. The app shows five bikes as bars, as long as the days they have waited. A cargo bike has waited nine days and is red.",
    object: [946, 1082],
  },
  {
    id: "bakery",
    word: "one bakery",
    app: "Butter & Fig",
    initials: "BF",
    screens: [
      ["Cakes", "cake"],
      ["Shopping list", "list"],
      ["Deposits", "card"],
      ["Customers", "people"],
      ["Recipes", "table"],
      ["Enquiries", "chat"],
    ],
    chat: [
      ["day", "Monday"],
      ["you", "Mrs Ruiz wants a third tier. Twelve days before the wedding."],
      ["app", "That makes 80 slices. Add 2 kg of lemon curd to the shopping list?"],
      ["day", "Yesterday"],
      ["you", "Yes, and ask for a deposit this time."],
      ["app", "€120 is noted as open. It shows on her order."],
      ["day", "Today"],
      ["you", "I can’t read my own cake book. One shelf per day please."],
      ["app", "Should I draw the tiers and the flavours too?"],
      ["you", "Yes, then Tom can stop asking me what goes where."],
      ["app", "Here’s Butter & Fig."],
    ],
    alt: "A two-tier cream cake with figs next to the app Inhouse made for a bakery. The app shows eleven cake orders standing on three shelves, one for each pickup day, drawn with their tiers and flavours.",
    object: [762, 982],
  },
  {
    id: "florist",
    word: "one florist",
    app: "Stem",
    initials: "S",
    screens: [
      ["Market list", "flower"],
      ["Weddings", "calendar"],
      ["Cooler", "box"],
      ["Standing orders", "table"],
      ["Customers", "people"],
      ["Messages", "chat"],
    ],
    chat: [
      ["day", "Monday"],
      ["you", "I buy at 5 am and I’m still counting on my fingers"],
      ["app", "I can add up the stems from this week’s orders."],
      ["day", "Yesterday"],
      ["you", "The Hart wedding went from 18 tables to 26."],
      ["app", "That’s 64 more ranunculus. They’re on the list."],
      ["day", "Today"],
      ["you", "Draw the list so I can read it half asleep."],
      ["app", "One flower each, as tall as the number you need?"],
      ["you", "Perfect. Leave out what’s still in the cooler."],
      ["app", "Here’s Stem."],
    ],
    alt: "A wrapped bouquet next to the app Inhouse made for a florist. The app shows the list for the flower market as seven drawn flowers, each as tall as the number of stems to buy. Ranunculus is the tallest with 208.",
    object: [1028, 1064],
  },
  {
    id: "cleaning",
    word: "one cleaning crew",
    app: "Bright Side",
    initials: "BS",
    screens: [
      ["Week plan", "calendar"],
      ["Buildings", "building"],
      ["Keys", "key"],
      ["Cleaners", "people"],
      ["Extra hours", "clock"],
      ["Invoices", "table"],
    ],
    chat: [
      ["day", "Monday"],
      ["you", "Marta says she worked 44 hours?"],
      ["app", "She did. She covered for Dele on Wednesday and Thursday."],
      ["day", "Yesterday"],
      ["you", "Ok, pay her. Next time I want to know before."],
      ["app", "Anyone over 40 now shows up while you plan."],
      ["day", "Today"],
      ["you", "Friday at the dentist is empty. Who lives close?"],
      ["app", "Yusuf. He has 8 hours left this week."],
      ["you", "Give it to him. And one colour per building please."],
      ["app", "Here’s Bright Side."],
    ],
    alt: "A yellow bucket with gloves next to the app Inhouse made for a cleaning crew. The app shows the week as a grid, one row for each of five people and one colour for each building. Marta’s row is marked as four hours over.",
    object: [812, 998],
  },
  {
    id: "surf-school",
    word: "one surf school",
    app: "Low Tide",
    initials: "LT",
    screens: [
      ["Lessons", "wave"],
      ["Boards", "board"],
      ["Wetsuits", "list"],
      ["Bookings", "chat"],
      ["Instructors", "people"],
      ["Prices", "table"],
    ],
    chat: [
      ["day", "Monday"],
      ["you", "Eight beginners, no water. Again."],
      ["app", "Low tide was at 11:20. Should lessons follow the tide?"],
      ["day", "Yesterday"],
      ["you", "YES. Nobody goes in for two hours around low."],
      ["app", "I moved three lessons. Kids start at 8:30 on Saturday."],
      ["day", "Today"],
      ["you", "Show me the tide with the lessons on it."],
      ["app", "With the boards you have left for each day?"],
      ["you", "Yes. And keep noon free, that’s lunch."],
      ["app", "Here’s Low Tide."],
    ],
    alt: "A cream surfboard with a wetsuit next to the app Inhouse made for a surf school. The app shows Saturday’s tide as a wave. Three lessons sit on it while the water is high enough, and low tide at 12:10 is marked as lunch.",
    object: [640, 1104],
  },
  {
    id: "moving",
    word: "one moving company",
    app: "Haul",
    initials: "H",
    screens: [
      ["Today’s truck", "truck"],
      ["Crew", "people"],
      ["Quotes", "list"],
      ["Customers", "people"],
      ["Storage", "home"],
      ["Hours", "clock"],
    ],
    chat: [
      ["day", "Monday"],
      ["you", "We drove twice. The piano didn’t fit and the customer filmed it."],
      ["app", "The list added up to 31 m³. Your truck takes 28."],
      ["day", "Yesterday"],
      ["you", "And nobody saw that?"],
      ["app", "It was in row 214 of the spreadsheet."],
      ["day", "Today"],
      ["you", "Draw me the truck. What’s in, what still fits."],
      ["app", "Piano goes in first, because it comes out last?"],
      ["you", "You’d make a decent mover."],
      ["app", "Here’s Haul."],
    ],
    alt: "Stacked moving boxes with a plant and a lamp next to the app Inhouse made for a moving company. The app shows the truck from the side with a piano, a sofa, a wardrobe, a fridge and 42 boxes inside, 3.5 cubic metres free, and the three stops of the day below.",
    object: [820, 1056],
  },
];
