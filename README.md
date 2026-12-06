# Relay Rush

Relay Rush is a 60-second reaction game for two people sharing a screen. It runs in a browser with local assets and requires no installation.

## Play locally

Open `index.html` in Chrome, Edge, or another current browser, or run `python -m http.server 8765` from this folder and open `http://localhost:8765`.

Select **Start match**. Player 1 presses **F** and Player 2 presses **J**. Both can use the on-screen pads on a touchscreen. Wait for **NOW!** or the center light. The first input scores one point. Pressing early gives the other player a point. If both players wait too long, the next round starts with the score unchanged. After 60 seconds, use **Play again** to reset both scores.

Opening the rules or hiding the page pauses the match. Sound cues are optional and the signal always has a text label.

Select **Solo practice** to try three rounds on your own. Press **F** or tap the pad when you see **NOW!**. A false start or a missed signal uses up the round. The results show how many signals you caught and your fastest valid reaction. From there, start a match or practice again.

## Project

The arena and score effects are drawn in CSS. The browser runs all game logic, uses its monotonic clock for timing, and synthesizes the optional audio cues. There are no external requests in play. The HTML was processed with the JetBrains PyCharm 2025.2.1.1 formatter. Game behavior was checked in Chrome with keyboard input and emulated touchscreen input.

The game source uses the MIT license. The two bundled fonts use the SIL Open Font License. Their notices are in `fonts/`.

