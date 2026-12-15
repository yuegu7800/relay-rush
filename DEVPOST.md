# Relay Rush

## Tagline

One screen, four players. Race the light or pass it around your team to set the fastest lap at the booth.

## Inspiration

At an esports booth, a visitor might arrive alone, with a friend, or with a whole group. We wanted everyone to be able to play on the same device while the next group watched a score they could try to beat.

## What it does

Relay Rush starts with a 30-second duel. Press F or J when the center turns green and says NOW! The first valid press scores, and both players can see their reaction times. The gear changes the player count, duration and keys. On touchscreens, three or four players can tap their own corners.

In Team Relay, two to four players take turns. Each green light belongs to the highlighted player. An early press or miss sends the team back to the first leg. Finish a lap and the game adds up the team's reaction times. Enter a nickname to put the fastest lap on the daily board alongside teams of the same size.

Fake Out adds red decoys. Survival gives each player three lives and shortens the time to react every round. A solo player can run a 20-second challenge and compare their fastest reaction with their previous run. The results include a reaction chart, hit rate, average, early presses and misses. A three-round warm-up is available under How to play.

## How it was built

Relay Rush uses vanilla JavaScript, HTML and CSS with bundled fonts and optional Web Audio cues. JetBrains PyCharm 2025.2.1.1 formatted the original HTML entry point. The game can run offline. English and Chinese labels follow the browser language, and players can switch languages between matches.

## Challenges and testing

Awarding the first point should still let the other players see how close they came. Each player gets one valid reaction per signal, and the first response locks the point. False starts, missed signals and automatic points have their own labels. Chrome tests with Playwright covered four-player handoffs, false starts, survival, pausing and local rankings. Layout checks covered nine viewport sizes with emulated touch. The demonstration uses simulated keyboard input and edited gameplay excerpts.

## Methodology

The booth needs short turns and a reason to come back. The default duel starts with one click. In the relay, visitors can follow the highlighted runner while teammates watch their own corners. The daily top ten stays on the booth browser, so the next team can chase a visible lap time without creating accounts. Staff can clear the board between events.

## Links

- [Playable demo](https://yuegu7800.github.io/relay-rush/)
- [Source repository](https://github.com/yuegu7800/relay-rush)
- [Relay Rush 2.0 gameplay video](https://youtu.be/EF9bA4M0sog)
- [Category 3 · Event Mini Game rules](https://cloud9.devpost.com/rules)
