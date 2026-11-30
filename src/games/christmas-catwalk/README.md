# Christmas Catwalk

A rhythm game on a festive stage. Dancers in glam Christmas party outfits strut
in from the right, dancing as they go, while it snows.

## How to play

- Each dancer has a move shown as an arrow above their head: ← ↑ → ↓.
- When the dancer reaches the spotlight in the middle of the stage, press the
  matching arrow key. WASD works too: A is ←, W is ↑, D is → and S is ↓.
- A press judges the waiting dancer nearest the spotlight, if one is within
  90 px of its centre. A press with nobody that close does nothing.
- A round lasts 60 seconds. The stage scrolls at 140 px/s at the start and
  speeds up by 2 px/s every second, up to 240 px/s.
- When the round ends you see your score, your best combo, and how many dancers
  were perfect, good and missed. Press Enter or Space, or click, to play again.

The dancers wear six outfits: a Santa suit, a velvet Mrs Claus dress, an elf
costume, a reindeer onesie with antlers, a tinsel jumpsuit, and gold sequins
with a star headpiece. They bob, sway, spin, kick and do jazz hands.

## Scoring

Timing is measured from the centre of the spotlight, edges included:

| Distance from the centre | Judgement | Points |
| ------------------------ | --------- | ------ |
| up to 20 px              | Perfect   | 100    |
| up to 50 px              | Good      | 50     |
| further, or wrong key    | Miss      | 0      |

- A dancer who leaves the spotlight (more than 50 px past its centre) with no
  key press is a miss, counted once.
- Each dancer is judged once. Pressing again on a dancer already judged does
  nothing.
- Hits build a combo. The multiplier is x1 for your first 5 hits in a row, x2
  for the next 5, x3 for the 5 after that, and x4 from the 16th hit in a row
  on. A miss resets the combo and the multiplier to x1.
- Every tenth dancer is a **showstopper** in gold sequins, worth triple points
  on top of the multiplier.
- The snow gets heavier as the combo grows: 40 flakes, plus 4 for every hit in
  the combo, up to 200. After a miss it goes back to a light fall.

Your final score is saved to the carnival's score board when the round ends.

## Files

- `game.ts`: the game logic (`createState`, `createLineup`, `press`, `step`,
  `judgeTiming`, `pointsFor`, `multiplierFor`, `snowDensity`, `speedAt`,
  `moveForKey`) and the `christmasCatwalk` entry, the default export the
  midway finds.
- `game.test.ts`: tests for the game logic.
