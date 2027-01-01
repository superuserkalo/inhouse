# Working in this repository

Read `docs/architecture.md` first, then `app/shared/types.ts`. The types file is the contract between the worker,
the interface and the screens; change it before changing either side.

## Commands

Run these in `app/`: `npm run dev`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e`,
`npm run build`. In `site/`: `npm run dev`, `npm run lint`, `npm run typecheck`, `npm run build`.

## Rules

- **Live data.** The assistant only changes live rows or calls outside services through an `Action` in
  `worker/actions.ts`. Never add a tool that skips `propose`.
- **Roles.** Every data request passes `checkData` inside the `Data` object and every method passes `checkMethod`.
  A new method needs an entry in `worker/methods.ts` and, if members or guests may not use it, in `worker/access.ts`.
- **Screens are untrusted.** Do not add `allow-same-origin`, network access or new `FrameToHost` messages without
  a reason written in `docs/security.md`.
- **Nothing is dropped.** Removed tables and fields are hidden. Versions have to stay restorable.
- **Errors.** Throw `Problem` with a sentence the owner of a shop understands. Anything else becomes a generic 500.
- **Words.** Interface text says app, table, field, screen, draft, live. Not blueprint, schema, deploy or cron.
- **Look.** No hairline borders, eyebrow labels, gradients, glows or emoji. Separate areas with tone and space.
  Use the tokens in `app/shared/theme.css`.
- **Dependencies.** Prefer a few lines over a package.

Tests in `app/test/worker` run offline. `fake-model.ts` plays scripted assistant replies.
