---
title: Deploy your own
description: Put Inhouse on your own Cloudflare account.
order: 2
---

# Deploy your own

Inhouse runs in your own Cloudflare account. There is no server to look after and no database to set up.

## What you need

- A [Cloudflare account](https://dash.cloudflare.com/sign-up)
- [Node.js](https://nodejs.org) 24 or newer

## Deploy from your computer

```sh
git clone https://github.com/superuserkalo/inhouse
cd inhouse/app
npm install
npx wrangler login
npm run deploy
```

The last command prints your address, for example `https://inhouse.your-name.workers.dev`.

**Open it right away and create your account.** The first account owns the installation. After that, people need an
invite link from you.

### Set a secret for saved keys

API keys you save in Inhouse are encrypted. By default the encryption key is created on first use and stored in
your own Cloudflare account next to the data. To keep it separate, set your own before you save any keys:

```sh
openssl rand -base64 32 | npx wrangler secret put APP_SECRET
```

Keep a copy. If it changes, you have to enter your API keys again.

## Settings

Change these in `app/wrangler.jsonc` under `vars`, then run `npm run deploy` again.

| Setting | Default | What it does |
| --- | --- | --- |
| `SIGNUPS` | `invite` | `open` lets anyone create an account and a business on your installation. `closed` lets nobody, for an installation that only shows the demo. |
| `PUBLIC_PAGES` | `on` | `off` stops screens from being shared with people outside the team |
| `AI_MODEL` | `@cf/zai-org/glm-5.3` | The [Workers AI model](https://developers.cloudflare.com/workers-ai/models/) used until a business chooses its own. It has to support function calling. |
| `AI_DAILY_LIMIT` | empty | How many assistant replies one business can start per day on the built-in model |
| `DEMO` | `off` | `on` adds a "Try the demo" button that gives each visitor a throwaway business for a day |

Think about cost before you set `SIGNUPS` to `open`: everyone who signs up uses your Workers AI allowance. Set
`AI_DAILY_LIMIT` as well.

## What it costs

Inhouse is free. You pay Cloudflare and your AI provider directly.

- **Cloudflare.** The free plan includes the SQLite Durable Objects that Inhouse needs, with daily limits. See
  [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/).
- **AI.** The default model, GLM 5.3, builds a first app in under a minute and needs Cloudflare's
  [Workers Paid plan](https://developers.cloudflare.com/workers/platform/pricing/). You can use your own Anthropic key or
  any OpenAI-compatible service instead, in **Settings, AI model**.

### On the free plan

Some models run within Cloudflare's [free daily AI allowance](https://developers.cloudflare.com/workers-ai/platform/pricing/).
GLM 4.7 Flash did best in our tests. Set it in `app/wrangler.jsonc` and deploy again:

```jsonc
"AI_MODEL": "@cf/zai-org/glm-4.7-flash"
```

Expect several minutes for a first app, simpler screens and more corrections. It is good enough to find out whether
Inhouse suits you.

Using a finished app needs no AI at all.

## Your own domain

In the Cloudflare dashboard, open the Worker, then **Settings, Domains and routes**, and add a custom domain.

## Update

```sh
git pull
npm install
npm run deploy
```

Your data stays where it is.

## Remove

Delete the Worker in the Cloudflare dashboard. This deletes all data. Export what you need first: **Settings,
Business** exports the app and each table.
