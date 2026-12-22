# Asking price

A daily game: everyone gets the same five US home listings and guesses each hidden asking price. One guess per home. Points go by how far off you are as a percentage of the price (`TIERS` in `game.js`), up to 100 a home. The highest total wins; 500 is perfect. New homes at midnight Eastern.

## Run it

It is a static site with no build step or dependencies.

    python3 -m http.server 8000

Then open http://localhost:8000. (Opening `index.html` directly won't work, because the page fetches its data.)

## Files

- `index.html`: page and styles
- `game.js`: daily puzzle, scoring, saved progress, sharing
- `art.js`: illustrations for homes without photos
- `agents.js`: the brokers' page (`#brokers`), where listings are added and approved
- `homes.json`: 30 **made-up** sample homes, used five a day and repeating every six days

## Listings from brokers

The `#brokers` page needs an address, photos and contact details. A Zillow, Redfin or Realtor.com link fills in the address from the text of the link; the site itself is never opened. Price, type, beds, baths and size are optional for the broker, and whoever approves the listing looks up and types in any that are missing. An automatic lookup by address needs a data service and a server. Each approved listing goes to the next day with room, and a day switches from samples to real homes once it has five.

This page uses the storage built into claude.ai artifacts (`db` and `assets`), so it only works in the hosted artifact, for people invited as editors. Opening it to any broker needs a server with its own storage and sign-in. Emails stay in `submissions`, which only editors can read. `listings`, including prices for upcoming days, is readable by signed-in players who go looking.

## Using real listings from RentCast

    RENTCAST_API_KEY=... node scripts/fetch-daily.mjs

This picks five random active listings from RentCast and writes `daily/YYYY-MM-DD.json` (Eastern date). The game uses that file instead of the samples. It has to run once a day, before midnight Eastern, with the next date as its argument. Nothing schedules it yet.

The script has only been tested against a stand-in server, not the live service. It doesn't fetch photos, so the game shows a labelled drawing. To show photos, add `photos` (a list of image URLs you are licensed to display) to each home.

Prices ship to the browser, so a determined player can look them up, and scores are stored only on the player's device. A public leaderboard would need a server that holds the prices and checks the guesses.
