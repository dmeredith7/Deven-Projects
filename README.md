# Asking price

A daily game: everyone gets the same five US home listings and guesses each hidden asking price. One guess per home, 1,000 points for a perfect guess, minus 20 for every 1% off. New homes at midnight Eastern.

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

Publish `daily/YYYY-MM-DD.json` (Eastern date) and the game uses it instead of the samples. It is an array of five homes with the same fields as `homes.json`, but with `photos` (a list of image URLs) in place of `art`.

Nothing generates these files yet. It needs a listing source whose license allows showing the photos and prices.

Prices ship to the browser, so a determined player can look them up, and scores are stored only on the player's device. A public leaderboard would need a server that holds the prices and checks the guesses.
