export const REPO = "https://github.com/superuserkalo/inhouse";
export const DEMO_URL = process.env.NEXT_PUBLIC_DEMO_URL || undefined;

export const TITLE = "Inhouse: software for one business, yours";
export const DESCRIPTION =
  "Tell Inhouse how your business works, or drop in the spreadsheet it runs on, and get an app built for exactly that. Free, open source and on your own Cloudflare account.";

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`) ||
  "http://localhost:5201"
).replace(/\/$/, "");
