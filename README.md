# Renewal Radar

A small studio earns money on recurring work: retainers, hosting, maintenance. The renewal date lives in
someone's head or a chat thread, the date passes, the client keeps using the thing, and the money is never
collected. Renewal Radar takes the client list as a CSV and answers three questions:

1. Which renewals are due in the next 30 days, and how much money is that?
2. Which renewal dates have **already passed** without being renewed?
3. What is the exact message to send each client?

Plain HTML, CSS and JavaScript. No backend, no build step, no dependencies, no trackers. The CSV is read in
the browser and never uploaded.

## Run it

Open `index.html`, or use the deployed copy on GitHub Pages. Click **Load the sample pipeline** to see it work
with the sample data in `sample_clients.csv`.

## Input format

```
client,service,amount,start_date,cycle_days,notes
Northline Interiors,Website maintenance,4500,2026-09-15,90,quarterly retainer
```

- `start_date`: the first day of the current cycle, `YYYY-MM-DD`.
- `cycle_days`: the billing cycle in days (30 monthly, 90 quarterly, 365 yearly).
- `amount`: the amount collected at each renewal, in rupees. Quoted fields with commas are supported.
- A row missing a client, service, amount, valid date or cycle is **flagged, not guessed**: it appears in the
  problems list and gets no message.

## How the dates are worked out

For a row with start `s` and cycle `c`, the next renewal is the first `s + k·c` that is on or after today, and
the last renewal is the largest `s + k·c` on or before today (`k` a whole number). If the last renewal is within
the grace window (7 days by default) and today is past it, the row is marked **slipped**: that money was due and
nobody renewed it. Everything else due within 30 days is **due**; the rest is **later**.

## Tests

```bash
node test.js
```

33 checks cover date parsing, cycle arithmetic, CSV quoting, incomplete rows, the risk total, sorting and the
message builder.

## Status of the work

Built during hackmas 2026 (30-31 December 2026). No code is reused from any other project.
