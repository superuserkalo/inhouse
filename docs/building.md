---
title: Building with the assistant
description: How drafts, checks, versions and imports work.
order: 3
---

# Building with the assistant

## Draft and live

Your app exists twice. **Live** is what your team uses. **Draft** is where you and the assistant change things.

The draft gets a copy of your live rows when the first change is made (up to the newest 5,000 per table). It
stays as it is until you apply or discard it. Changes your team makes in the live app meanwhile are safe:
applying a draft changes tables and screens, never existing live rows.

There is one draft per business, shared by all admins and all chats.

## What to ask for

Describe the situation, and the assistant picks the solution. "Two people took the same booking yesterday" gives
it more to work with than "add a column".

Screens can be lists, boards, calendars, reports, forms, calculators or something that only exists in your trade.

## Checks

When the assistant writes a screen, your browser opens it out of sight and reports back what it shows, or the
error. The assistant fixes errors before it finishes. This needs the builder to be open. If you close it, the
assistant keeps working but cannot try its screens.

If a screen still breaks, it shows a message with a button that sends the error to the chat.

## Importing spreadsheets

Attach a CSV or Excel file to a message. Up to 20,000 rows and 80 columns per file; for Excel files the first
sheet is used. Column types are guessed from their content: dates, money, yes/no, email addresses, and repeated
values as a choice.

Dates like 03/04/2027 are read as day first. If your file uses month first, say so in the message.

## Versions

Every apply saves a version with a note. Restoring one puts it into the draft, so you can look before you apply
it. Tables and fields that were removed since come back with their rows, because Inhouse hides them instead of
deleting them.

Rows themselves are not part of a version. Cloudflare keeps a 30-day history of the database that an
administrator can use in an emergency, see
[point-in-time recovery](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/#pitr-point-in-time-recovery-api).

## Building an app for someone else

**Settings, Business, Export app** saves the tables and screens as one file, without any data. Import it in another
business to start from there. This is how one app for a bike shop becomes the starting point for the next one.
