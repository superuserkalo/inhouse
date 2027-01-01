# Contributing

Bug reports, fixes and documentation are welcome. For a new feature, open an issue first and describe the
situation in a real business that needs it. Inhouse stays small on purpose.

## Run it

You need Node 24 and a free Cloudflare account, because the built-in AI models run there even in development.

```sh
git clone https://github.com/superuserkalo/inhouse
cd inhouse/app
npm install
npx wrangler login
npm run dev
```

Open http://localhost:5173 and create the first account. Local data lives in `app/.wrangler`. Delete that folder
to start over. To work without a Cloudflare account, choose another AI provider in Settings, AI model.

## Where things are

| Folder | What it is |
| --- | --- |
| `app/shared` | Types and colours shared by everything. Start with `types.ts`. |
| `app/worker` | The backend: accounts, workspaces, data and the assistant |
| `app/src` | The interface |
| `app/frame` | What generated screens run in, and `KIT.md`, the reference the assistant writes them from |
| `site` | The website and the docs pages |
| `docs` | The docs themselves |

[docs/architecture.md](docs/architecture.md) explains how they fit together.

## Check it

```sh
npm run lint
npm run typecheck
npm test            # backend, in the Workers runtime, offline
npm run test:e2e    # screens and interface, in Chrome
```

`npm run format` fixes most lint messages.

## What makes a change easy to accept

- It does one thing, and the description says what gets better for the person using it.
- Text in the interface uses plain words. A shop owner should understand every sentence.
- Interface changes come with a screenshot in light and dark, and at phone width. Keyboard use still works.
- Anything that reaches live data or the outside world goes through `worker/actions.ts`, so it can be approved.
- A change to `KIT.md` is a change to what the assistant builds. Try it on two different businesses before and
  after, and say what you saw.

By contributing you agree that your work is published under the [MIT licence](LICENSE).
