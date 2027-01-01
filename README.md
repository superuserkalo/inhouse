<p align="center">
  <img src="app/public/favicon.svg" width="72" height="72" alt="">
</p>

<h1 align="center">Inhouse</h1>

<p align="center">
  Your spreadsheet, made into an app.<br>
  Describe your business and get the internal app it runs on. Open source, on your own Cloudflare account.
</p>

<p align="center">
  <a href="https://github.com/superuserkalo/inhouse/actions/workflows/check.yml"><img src="https://github.com/superuserkalo/inhouse/actions/workflows/check.yml/badge.svg" alt="Check"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-0b6e3e.svg" alt="MIT licence"></a>
</p>

![A bike workshop's app in Inhouse: the chat on the left, the workshop board on the right](.github/media/builder.png)

Every business has a spreadsheet everybody there knows about. Inhouse turns it into software made for exactly that
work. Drop in the file, paste your website, or write a few sentences. An assistant builds the tables and screens.
You try the result on a copy of your data, and apply it when it is right.

- **Made for one business.** A workshop board, a week plan, a quote calculator, in your own words and colour.
- **Draft first.** The assistant only changes a draft. You see what changes, apply it, and can go back to any version.
- **It asks.** Before it changes a real record or calls an outside service, it shows exactly what it will do.
- **It keeps working.** Agents answer questions about your data and run routines, like a summary every Monday.
- **For the whole team.** Roles, invite links, admin-only tables, and public screens such as a booking form.
- **A real app.** Install it on Mac, Windows, Linux or a phone, with its own icon and window.
- **Yours.** It runs on your Cloudflare account. Export the app as a file and every table as CSV.

## Get your own

You need a [Cloudflare account](https://dash.cloudflare.com/sign-up) and [Node.js](https://nodejs.org) 24 or newer.

```sh
git clone https://github.com/superuserkalo/inhouse
cd inhouse/app
npm install
npx wrangler login
npm run deploy
```

Open the address it prints and create your account right away: the first account owns the installation.

The assistant uses Cloudflare's own AI models, so there is no API key to set up. The default model needs
Cloudflare's paid plan. The [deploy guide](docs/deploy.md) explains how to run on the free plan, and how to use Anthropic
or any OpenAI-compatible service instead.

## Docs

[Getting started](docs/getting-started.md) ·
[Deploy](docs/deploy.md) ·
[Building](docs/building.md) ·
[Agents, routines and approvals](docs/assistant.md) ·
[Connections](docs/connections.md) ·
[Team and public pages](docs/team.md) ·
[Security](docs/security.md) ·
[Architecture](docs/architecture.md) ·
[Kit for screens](app/frame/KIT.md)

## How it works

One Cloudflare Worker, three Durable Object classes, no other services. A business's app is plain data: tables and
small TSX screens, saved as versions. Generated screens run in a sandboxed frame without network access and ask the
page around them for data, which the server checks against the person's role. [Read more](docs/architecture.md).

## Contribute

[CONTRIBUTING.md](CONTRIBUTING.md) explains how to run and test it. Found a security problem?
[Report it privately](SECURITY.md).

Inhouse is young. Back up what matters, and expect things to change.

## Licence

[MIT](LICENSE). The idea of software that designs itself around a business came from Shopify's Shell. Inhouse is an
independent project, shares no code with it and is not affiliated with Shopify.
