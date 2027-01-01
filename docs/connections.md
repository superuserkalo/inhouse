---
title: Connections
description: Let agents use the tools you already have.
order: 5
---

# Connections

Admins add connections in **Settings, Connections**. The assistant can use all of them. Other agents only use the
ones you choose for them. Connections are for agents; screens cannot reach them.

## MCP servers

Many services offer an MCP server, which is a ready-made set of tools for AI assistants. Enter its address. If the
service wants you to sign in, a **Sign in** button appears and takes you there.

If it uses a key instead, enter the key and the header it belongs in. For most services that is `Authorization`
with the value `Bearer your-key`.

Tools the service marks as read-only fall under the "Read from" rule, all others under "Make changes in".

## Any other API

Choose **API** and enter the base address, the header and the key. Then tell the assistant what you need, and paste
the part of the service's documentation that describes it.

For example:

- Address: `https://api.example.com/v1`
- Header: `Authorization`
- Key: `Bearer your-key`

Requests are sent as JSON, so an API that only accepts forms does not work this way. Requests can only go to
addresses below the one you entered.

## Keys

Keys are encrypted and added to a request on the server. The assistant, the screens and your team never see them.
Use a key with as few rights as the job needs.
