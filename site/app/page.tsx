import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Home } from "@/components/home/home";
import { screenFonts } from "@/lib/fonts";
import { DESCRIPTION, REPO, SITE_URL } from "@/lib/site";
import "./home.css";
import "@/components/home/window.css";
import "@/components/home/screens/screens.css";

export const metadata: Metadata = { alternates: { canonical: "/" } };

const QUESTIONS: [question: string, answer: ReactNode][] = [
  [
    "What is Inhouse?",
    "An AI assistant that builds the app your business runs on. You describe the work in a chat. It makes the tables and the screens, and your team opens the result in a browser or installs it like any other app.",
  ],
  [
    "What can it build?",
    "The things you’d otherwise keep in a spreadsheet, a whiteboard or someone’s head. Lists, boards, calendars, forms, price calculators, or a screen that only makes sense in your trade. A page can also be open to customers, such as a booking form. The six on this page are examples we drew by hand.",
  ],
  [
    "Can I start from my spreadsheet?",
    "Please do, it’s the best start. Drop in the Excel or CSV file, up to 20,000 rows, and the assistant sees your real columns and the words you use. From an Excel file it reads the first sheet.",
  ],
  [
    "Is it safe to let an AI change things?",
    "It works on a draft with a copy of your data. Only a person can apply the draft, after seeing what will change. Before it touches a real row it asks you. Every applied draft is saved as a version, and you can go back to any of them.",
  ],
  [
    "Can my team use it?",
    "Yes. Send them an invite link. Members use the app, admins can change it, and a table with salaries can stay closed to everyone but admins.",
  ],
  [
    "What does it cost?",
    "Inhouse is free. You pay Cloudflare and your AI provider directly, and nothing to us. The default AI model needs Cloudflare’s paid plan, others run on the free one. AI only costs money while it builds or answers. Using a finished app needs none.",
  ],
  [
    "Where does my data live?",
    "In your own Cloudflare account. We never see it. What you write to the assistant, and the rows it looks up, go to the AI provider you picked.",
  ],
  [
    "Can I build apps for my clients?",
    "Yes. Build one for a bike shop, export it as a file without the data, and start the next bike shop from there. The licence is MIT, so what you charge is up to you.",
  ],
  [
    "What can’t it do?",
    "It has no checkout and it isn’t your accounting. And AI makes mistakes. That’s why there is a draft, and why you should check the numbers that matter.",
  ],
];

const data = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Inhouse",
  description: DESCRIPTION,
  url: SITE_URL,
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  license: `${REPO}/blob/main/LICENSE`,
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
};

export default function HomePage() {
  return (
    <div className={screenFonts}>
      <Home>
        <h2 id="learn-title">Every business has that one spreadsheet</h2>
        <p>
          Everybody at work knows it. It has eleven tabs, one person understands it, and nobody dares to sort
          column F. The whole business runs on it.
        </p>
        <p>
          You’ve looked for real software. But software companies build for thousands of businesses at once,
          so you get the average of them all: forty features you don’t need, and no place for the one thing
          you do every day.
        </p>
        <p>
          Building something for a single business used to cost more than the business made. That has changed.
          You can describe how you work on Monday and use the app on Tuesday.
        </p>
        <p>
          It should also belong to you. Inhouse is open source and runs on your own Cloudflare account. If we
          disappear, your app doesn’t notice.
        </p>
        <p className="learn-links">
          <Link href="/docs">Read the docs</Link>
          <a href={REPO}>See the code</a>
        </p>
        <div className="questions">
          {QUESTIONS.map(([question, answer]) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </Home>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
      />
    </div>
  );
}
