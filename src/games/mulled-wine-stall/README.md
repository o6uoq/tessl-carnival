# Mulled Wine Stall

Brew a pot of mulled wine before the market closes. A second, fuller mulled
wine game beside the basic [Mulled Wine](../mulled-wine/README.md) booth.

## How to play

- Move the pot along the counter with the arrow keys or A/D, or move the mouse
  over the booth and the pot follows it.
- Ingredients fall from the top: orange slices, cinnamon sticks, cloves, star
  anise and honey. Catch them in the pot.
- Spoilers fall too: ice cubes and old socks. Keep them out.
- The heat gauge on the right drifts down all the time. Hold Space to stoke the
  fire and raise it. Keep it inside the marked mulling zone.
- The recipe card shows three ingredients. Catch them in that order to brew a
  perfect batch, and a new recipe appears.
- Things fall a little faster as the round goes on.
- A round lasts 60 seconds. Click or press Enter on the closing screen to play
  again.

## Scoring

| What happens                      | Effect                                                      |
| --------------------------------- | ----------------------------------------------------------- |
| Ingredient, pot mulling           | 10 points times the streak multiplier, and the streak grows |
| Ingredient, pot too cold          | No points, and the streak stays where it is                 |
| Spoiler (ice cube or old sock)    | -15 points (never below 0), cools the pot, streak resets    |
| Recipe finished in order, mulling | +100 bonus, and a new recipe                                |
| Recipe finished in a cold pot     | No bonus, and a new recipe                                  |
| Heat reaches the top of the zone  | The pot boils over: the streak resets and the heat drops    |

- **Heat** runs from 0 to 1 and never goes past either end. It falls by 0.06
  a second, and rises by 0.24 a second while you hold Space. The pot mulls
  from 0.35 up to 0.85. Below that it is too cold to score. At 0.85 it boils
  over, and the heat drops back to 0.6. A spoiler cools it by 0.2.
- **Streak:** good catches in a row (ingredients caught while mulling). The
  multiplier is x1 for the first five, x2 for the next five, then x3, the
  most it goes.
- **Recipe:** every ingredient you catch counts towards the order, hot or cold.
  A wrong ingredient breaks the order and you start the recipe again; if the
  wrong one is the recipe's first ingredient, it counts as the first step.
  Spoilers don't touch the recipe.

Your final score is saved to the carnival's score board when the round ends.

## Files

- `game.ts`: the game logic (`createState`, `step`, `movePot`, `updateHeat`,
  `catchItem`, `multiplier`, `newRecipe`) and the `mulledWineStall` entry, the
  default export the midway finds.
- `game.test.ts`: tests for the game logic.
