# Relay Rush 2.0

Relay Rush is a timed reaction game for one to four people sharing a screen. It runs in a browser with local assets and requires no installation.

## Play locally

Open `index.html` in Chrome, Edge, or another current browser, or run `python -m http.server 8765` from this folder and open `http://localhost:8765`.

Select **Start match** for a 30-second duel with **F** and **J**. Before a match or after the results, open the gear to choose one to four players, set a whole number of seconds from 5 to 300, or assign letters and digits. Solo starts at 20 seconds. Two, three and four players start at 30 seconds. Saving remembers the player count, each mode’s duration and the shared key assignments in this browser when storage is available.

Wait for **NOW!**, then press your key or tap your pad. The first eligible input scores. An early player sits out the current round. If only one opponent remains, that player gets the point. Tied leaders share first place. In timed solo play, catch as many signals as you can before time runs out. A solo false start consumes the round. **Play again** resets scores and best times.

## Modes

- **Classic** awards the first valid reaction. Solo runs highlight the fastest time.
- **Fake out** adds red STOP signals. Press only on green NOW!
- **Survival** starts everyone with three lives. Every valid hit scores. Early presses and misses cost a life. The response window falls from 1300 ms to 350 ms in 90 ms steps. Remaining lives decide the winner, with points breaking ties.
- **Team relay** takes two to four players. Follow the highlighted corner or key in order from P1. A miss or early press restarts the lap. The sum of reaction times for the fastest complete lap is the team result.

For three or four players, tap your own corner. The interface follows your browser language and offers an English/Chinese switch.

## Results

Your large readout shows a reaction in milliseconds or a round outcome. Early presses, missed signals and automatic points have separate labels. The smaller lines show your score and best reaction this match. Other eligible players can still record a time during the brief scoring display after the first response.

Select **Results** after a match to see ranks, best and average times, hit rate, early presses and misses. Solo results include a reaction chart, previous run and personal best per mode in this browser. Add a nickname to enter the daily top ten for a mode. Relay teams compete with other teams of the same size. Times and names stay on the device. The board resets at local midnight and can be cleared manually.

Opening the rules or hiding the page pauses the match. Sound cues are optional and the signal always has a text label.

Select **How to play → Start 3-round warm-up** to try three rounds on your own. Press Player 1’s assigned key or tap the pad when you see **NOW!**. A false start or a missed signal uses up the round. The results show how many signals you caught and your fastest valid reaction. From there, start a match or practice again.

## Project

The arena and score effects are drawn in CSS. The browser runs all game logic, uses its monotonic clock for timing, and synthesizes the optional audio cues. There are no external requests in play. The HTML was processed with the JetBrains PyCharm 2025.2.1.1 formatter. Game behavior was checked in Chrome with keyboard input and emulated touchscreen input.

The game source uses the MIT license. The two bundled fonts use the SIL Open Font License. Their notices are in `fonts/`.
