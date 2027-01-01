---
title: Agents, routines and approvals
description: What the assistant may do alone, what it asks for, and how to give work to it.
order: 4
---

# Agents, routines and approvals

## What needs your approval

| The assistant wants to | What happens |
| --- | --- |
| Change tables, screens or rows in the draft | It just does it |
| Read live rows | It just does it, within the rights of the person asking |
| Add, change or delete live rows | It asks |
| Read from or write to a connected service | It asks |
| Set up an agent or a routine | It asks |
| Apply the draft | It cannot. Only a person can. |

An approval shows exactly what will happen: each row with its old and new values, or the full request.

- **Allow once** does it this time.
- **Always allow** also saves a rule, for example "Change rows in Jobs". Rules are per table and per connection,
  and separate for reading and writing. Remove them in **Settings, Approvals**.
- **Decline** tells the assistant to leave it.

Members can allow changes to rows they have access to. Only admins can save rules or allow anything else.

## Agents

An agent is an assistant with its own job. Give it a name and instructions in **Settings, Agents**, for example:

> You handle overdue invoices. Be friendly and short. First reminder after 7 days, second after 21. Never mention
> late fees. Put every reminder you draft into the Reminders table.

Choose which connections it may use and whether it may change the app. Pick the agent when you start a chat.

## Routines

A routine is work on a schedule: "Every Monday at 8, list what is due this week and who has too much." Set one up
in **Settings, Routines** or ask for it in a chat. Times are in your business's timezone. Every run is a chat you
can open and continue.

Routines follow the same approval rules. When a routine needs an approval nobody has saved a rule for, it waits for
you. Routines never change tables or screens.

## Text from outside

Websites, files, rows and connected services can contain text that tries to give the assistant orders. It is told
to treat such text as information only, but no AI model follows that perfectly. This is why live changes and
outside calls ask first. Think twice before you choose "Always allow" for an agent that reads things strangers
write.
