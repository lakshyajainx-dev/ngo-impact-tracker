# NGO impact tracker

**Live:** https://ngo-impact-tracker-lime.vercel.app

Small NGOs are asked the same question by every donor: how many people did you reach, and how do you know? The answer usually sits in several volunteers' notebooks. This tool turns a simple activity log into a dashboard and a printable donor report.

**Status:** first version, December 2026. Not yet used by a working NGO. The activities you see on first open are made up.

## What it does

- **Log** each activity: date, programme, place, people reached, volunteers, hours and money spent.
- **Record how people were counted**: sign-in sheet, headcount or estimate. The dashboard shows how much of the total could be checked.
- **See** people reached by month, cost per person, and results by programme and place.
- **Print** a donor report, or copy it as text.
- **Import** a spreadsheet with its own column names. Bad rows are listed by number, never guessed.
- **Merge** volunteers' backup files into one. The newest edit wins, and deleted activities stay deleted.

## Choices worth knowing

- **No login and no server.** Data stays in the browser, and the site's security policy blocks the page from sending it anywhere. The cost: no live syncing between people, and clearing the browser deletes the data. Download backups.
- **"People reached" means attendance.** Someone who came twice is counted twice, and the report says so.
- **An unknown counting method becomes "estimate"**, the weakest claim.
- **Financial years run April to March**, and dates such as 9/4/2026 are read day first.

## Run it

Needs Node 20.11 or later. There is nothing to install.

```bash
npm run dev    # http://localhost:4310
npm test
```

`public/logic.js` holds the rules and `test/` covers them. `public/app.js` draws the page.

## How it was made

Built with AI assistance (Claude), which wrote the code. MIT licence.
