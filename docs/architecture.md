---
title: Architecture
description: How Inhouse is put together, and why.
order: 9
---

# Architecture

Inhouse turns a description of a business into the internal app that business runs on. An assistant
writes tables and screens, the owner looks at a draft, and applying the draft makes it live for the team.

Everything runs in one Cloudflare Worker with three Durable Object classes and static assets. There is no
other database, queue or server to set up.

```text
browser ──► Worker (worker/index.ts)
              ├─ Accounts   one per installation: people, sessions, memberships, invites
              ├─ Workspace  one per business: app, versions, chat, agents, routines, approvals
              └─ Data       two per business: "live" and "draft", holding only the business's rows
```

## The app is data

A business's app is a **blueprint**: app details, tables and screens, all JSON (`shared/types.ts`). A version
is a saved blueprint. Exporting, importing, restoring and comparing versions are all operations on that one
value.

- **Tables** describe fields. `Data` creates matching SQLite tables and only ever adds to them. Removing a
  table or field hides it, so an old version can always be restored without losing rows.
- **Screens** are TSX files the assistant writes against a small kit (`frame/KIT.md`). The worker compiles
  them with Sucrase when they are saved, so syntax errors go straight back to the assistant.

## Draft and live

The assistant changes only the draft. The first change copies live rows into the draft `Data` object, so the
preview is fully usable and nothing clicked in it touches real records. Applying:

1. updates the live tables,
2. moves imported spreadsheet rows across (sample rows stay behind),
3. saves a version and tells every open browser.

## Screens run in a box

A screen is code written by a model, so it is treated as untrusted. It runs in an iframe with
`sandbox="allow-scripts allow-forms allow-downloads"`: a separate origin with no cookies, no storage and no
network. Its only way out is a message port to the page around it, which accepts the few messages listed in
`FrameToHost`. The worker checks every data request again against the person's role.

The separate `Data` object is a second wall. Screens may run read-only SQL for reports, and the database that
SQL runs in contains nothing but the business's own rows. Keys, chats and accounts live elsewhere.

## The assistant

`worker/agent` runs a tool loop with the AI SDK inside the `Workspace` object. Tools come in two groups:

- **Building** tools edit the draft and never ask.
- **Working** tools read live rows freely, and create an approval before they change live rows, call an
  outside service or set up a routine. "Always allow" saves a rule that can be removed in settings.

After building, the assistant asks an open browser to render the changed screens out of sight and gets back
either the text on them or the error, and fixes what broke before it finishes.
