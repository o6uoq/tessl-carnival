# Mulled Wine

Pour yourself a mug of hot mulled wine, let it cool, then drink it down. Get
through as many mugs as you can before last orders.

## How to play

- Hold the mouse button on the game to tip the ladle and pour. Let go to stop.
  Aim for the dashed gold line on the mug: each mug has its own line.
- Pour past the brim and the wine spills: that mug is wasted, and the next one
  comes after a second.
- A fresh mug steams. The steam turns red while it's too hot to drink.
- Once the steam is no longer red, hold to drink and let go to stop. Drinking
  while it's too hot scalds you: you lose 10 points and wait a second.
- Drain the mug to the bottom and the next one arrives.
- The round lasts 45 seconds. Click on the game over screen to play again.

## Scoring

- **Pour:** up to 50 points for stopping on the gold line. You lose 10 points
  for every 5% of the mug you are off the line, down to 0.
- **Drink:** 30 points for a mug poured to the brim and drunk to the bottom,
  less for a mug poured short: a half full mug scores 15.
- **Scald:** minus 10 points, but your score never goes below 0.
- A mug you haven't finished when the clock runs out scores nothing more.

Your final score is saved to the carnival's score board when the round ends.

## Files

- `game.ts`: the game logic (`createState`, `press`, `release`, `step`,
  `pourScore`, `drinkScore`) and the `mulledWine` entry, the default export the
  midway finds.
- `game.test.ts`: tests for the game logic.
