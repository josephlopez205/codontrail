# CodonTrail

CodonTrail guides biologists who don't code from raw coding sequences to a selection test. The design borrows from trail signs and field guides: it shows where you are, what is ahead and what needs care.

This is a first version, made from the project plan. There was no existing brand to draw on, and there is no logo; the name is set in plain type.

## Principles

1. **One decision at a time.** Each step has one title, one main object and one primary button.
2. **The data is the picture.** Alignment and plot get the most space. Everything around them stays quiet.
3. **Nothing changes silently.** Every edit is stated in words, logged and can be undone.
4. **Limits stay next to findings.** Warnings about a result appear beside it, never on another page.

## Words

- Name the problem, why it matters, then what to do: "Stop codon inside Species_D, codon 48."
- Say "evidence consistent with episodic selection", never "proven".
- Buttons name the action and its object: "Mask 2 codons".
- Sentence case everywhere. No exclamation marks, no emoji.
- Every v0.1 result shows "Recombination was not checked."

## Color

- `paper` is the page and `sheet` is the working surface. Panels separate by tone, without borders or shadows.
- `forest` is for action and progress.
- `sign` is the header band; it stays deep green in both themes.
- `blaze` means "you are here": the current step and the selected codon. It never signals a warning.
- `hit` marks branches with evidence of selection. It always comes with a thicker line and a number, and every other branch stays gray.
- `stop` and `caution` are reserved for problems and always come with their icon and words.
- `base-a`, `base-c`, `base-g` and `base-t` appear only on bases. They were checked for color-blind separation; some pairs stay close, so every base shows its letter.

## Type

- National Park (`display`, `title`, `heading`), drawn from routed park signs, is for headings only.
- Atkinson Hyperlegible Next (`body`, `label`, `small`) is for reading.
- Atkinson Hyperlegible Mono (`sequence`) is for bases and sequence names, where similar characters must not be confused.
- The app serves these fonts itself, so no request leaves for a font service.

## Shape and space

- `radius-sm` for blazes and codon cells, `radius-md` for controls, `radius-lg` for panels.
- Controls are at least 44px tall.
- Below 760px, side panels move under the data.

## Icons

Three filled status icons: octagon (stop), triangle (caution), circle with a check (clear). Their outlines differ, so they work without color. Other controls use words.
