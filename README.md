# Asking price

A daily game: everyone gets the same five US home listings and guesses each hidden asking price. One guess per home. Points go by how many dollars off you are (`TIERS` in `game.js`), the five add up, and the lowest total wins; 0 is perfect. New homes at midnight Eastern.

## Run it

It is a static site with no build step or dependencies.

    python3 -m http.server 8000

Then open http://localhost:8000. (Opening `index.html` directly won't work, because the page fetches its data.)

## Files

- `index.html`: page and styles
- `game.js`: daily puzzle, scoring, saved progress, sharing
- `art.js`: illustrations for homes without photos
- `homes.json`: 30 **made-up** sample homes, used five a day and repeating every six days

## Using real listings

    RENTCAST_API_KEY=... node scripts/fetch-daily.mjs

This picks five random active listings from RentCast and writes `daily/YYYY-MM-DD.json` (Eastern date). The game uses that file instead of the samples. It has to run once a day, before midnight Eastern, with the next date as its argument. Nothing schedules it yet.

The script has only been tested against a stand-in server, not the live service. It doesn't fetch photos, so the game shows a labelled drawing. To show photos, add `photos` (a list of image URLs you are licensed to display) to each home.

Prices ship to the browser, so a determined player can look them up, and scores are stored only on the player's device. A public leaderboard would need a server that holds the prices and checks the guesses.
