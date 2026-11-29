# Solitaire

A quiet, typographic Klondike card game, also known as Patience. Built with plain HTML, CSS and JavaScript. No build step, no dependencies.

All card faces, suit shapes and layout are original; no classic card art or third-party assets.

## How to play

- Build the four **foundations** up from Ace to King, one suit each.
- On the **tableau**, stack cards downward in alternating colours. Move runs together. Only a King fills an empty column.
- Click the **stock** to draw (1 or 3 cards). When it runs out, click again to recycle the waste.

## Controls

| Action | Input |
| ------ | ----- |
| Move | Drag, or tap a card then its destination |
| Send to foundation / best spot | Double-tap a card |
| Draw | Tap stock, or D |
| Undo (unlimited) | U or Ctrl+Z |
| Hint | H |
| New deal / Restart | N / R |
| Finish (when solved) | F |
| Theme | T |

Score: +10 to a foundation, +5 waste to tableau, +5 per flipped card, -15 foundation back, -100 per recycle (Draw 1), plus a time bonus on a win.

## Features

Light and dark themes, seeded deals (`?seed=abc123&draw=3` is shareable), saved game, stats, keyboard and screen-reader labels, reduced-motion support.

## License

MIT
