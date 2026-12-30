# Ediverse impact tracker

Activities, learners and donor money for the Ediverse Youth Foundation, a youth-run NGO in Delhi NCR.

**Live:** https://ngo-impact-tracker-lime.vercel.app. Choose "Try it with sample data" to look around with made-up records.

**Status, 30 December 2026:** new and working, built with AI assistance. It holds no real Ediverse figures yet.

## What it does

- **Log an activity** in under a minute, on a phone, even with no signal. Entries wait on the phone and send themselves later.
- **Take a class register** by ticking names, and record reading and maths levels using the steps of India's ASER survey.
- **See what needs attention:** entries to check, children who stopped coming, donors overspent, goals behind.
- **Make a donor report** for one donor, programme or period, ready to print.
- **Public page** with checked totals only. Off until an admin turns it on.

## Rules behind the numbers

1. People are only added to people. Animals and items have their own totals.
2. People reached means attendance. Children in class are counted once each, from the register. The two are never mixed.
3. A second person must check each entry. Nobody can check their own.
4. A child tested once proves nothing, so progress counts only children tested at least twice, and shows falls as well as rises.
5. Every report says how people were counted.
6. A child's name is kept only with a guardian's recorded consent, and can be erased without changing any total.

## Limits

- One organisation per installation, plus temporary samples.
- No photo uploads; paste a link to a shared folder instead.
- It sends no SMS or email. Invites and password links are shared by hand.
- Figures are the organisation's own and are not audited.

## Run it

Needs Node 24.

```
npm ci
npm run dev     # http://localhost:4310, with a database in a local folder
npm test
```

In production it needs `DATABASE_URL` (Postgres) and `SETUP_CODE_SHA256`, the SHA-256 of a code you choose. Open `/start` with that code to make the first admin.

There is no framework. `src/core.js` is the small engine, `src/app.js` the pages, `src/figures.js` the counting rules. Font: Anek Latin (SIL Open Font License).
