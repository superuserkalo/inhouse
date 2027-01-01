---
title: Security
description: What protects your data, and what does not.
order: 7
---

# Security

Inhouse lets an AI model write code that runs next to your business data. This page explains what keeps that safe
and where the limits are.

## Where things are

Everything is stored in Durable Objects in your Cloudflare account. Cloudflare encrypts them at rest. Each
business has separate databases: one for its live rows, one for draft rows, and one for chats, settings and
versions. They share nothing with other businesses on the same installation except the list of accounts.

What you write to the assistant, and the rows it looks up, are sent to the AI provider you chose.

## Screens

Generated screens run in a sandboxed frame:

- It has no origin of its own, so it cannot read cookies or storage or touch the page around it.
- Its content security policy allows no network requests, outside images, forms or scripts. The page around it
  only allows frames from your own address, so a screen cannot leave by navigating away either.
- It can only ask the page for data, to open another screen, or to put text into the chat box. It cannot send a
  message or press apply.
- When someone clicks a phone number or an email address, the screen can ask the page to open it. The page opens only
  plain `tel:` and `mailto:` addresses, without prefilled text, and only right after a click.

Every data request goes to the server with the rights of the person who is looking at the screen.

## Reports

Screens and agents may run SQL to build reports. The query runs in a database that only contains your rows, inside
a transaction that is always rolled back, so it cannot change anything. Members cannot use tables they have no
access to, and visitors cannot run queries.

## The assistant

- It cannot apply a draft.
- Live changes and calls to services need an approval or a saved rule.
- It works with the rights of the person who wrote the message. Routines work with admin rights, without building.
- It can read public websites when asked. A page it reads could contain instructions. See
  [Text from outside](assistant.md#text-from-outside).

## Accounts

Passwords are hashed with scrypt. Sessions last 30 days and are stored as hashes. Repeated wrong passwords are
slowed down per account and per address. Requests from other websites are refused.

## Keys

API keys are encrypted with AES-GCM and never sent to a browser. Without `APP_SECRET`, the encryption key is
stored in the same Cloudflare account. Two exceptions: keys and sign-ins for MCP servers are also kept by the
connection library in the business's own database, protected only by Cloudflare's encryption.

## What this does not protect against

- **Someone with access to your Cloudflare account** can read everything.
- **Admins** are trusted. They can change the app, read all chats and use connections.
- **Wrong results.** A report can have a mistake in it. Check numbers that matter.
- **A misleading screen.** A screen could show something untrue. You see it in the draft before it goes live.

Found a problem? [Report it privately](https://github.com/superuserkalo/inhouse/security/advisories/new).
