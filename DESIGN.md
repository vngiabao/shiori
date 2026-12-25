---
name: Shiori - Japanese with Violetto
description: You sit at Violetto's typewriter and learn to write the letters other people dictate.
tokens: src/tokens.css
colors:
  ink: "#172c43"
  soft: "#3f536a"
  pencil: "#535e69"
  blue: "#23507f"
  red: "#a62c39"
  good: "#1c6b50"
  paper: "#f5dfc0"
  lit: "#fbedd6"
  line: "#c9ae86"
  night: "#16263f"
  cream: "#fbf1df"
  brass: "#d9b272"
colors-dark:
  ink: "#fbefd8"
  soft: "#d1dbe5"
  pencil: "#bbc9d9"
  blue: "#a8d3ff"
  red: "#ffadb1"
  good: "#96e1bc"
  paper: "#23354b"
  lit: "#30465f"
  line: "#647991"
  night: "#0e192b"
  cream: "#f5e9d1"
  brass: "#dcb77b"
type:
  head: Shippori Mincho 500
  interface: Source Sans 3 400/500/600
---

# Design system: Shiori

Approved by the owner on 2026-12-24 (`DESIGN-APPROVED.md`). What must survive every change is in `KEEP.md`. The full brief is `docs/design-concepts/2026-12-24-shiori-world/shape.md`. This file describes what is built. The look before it is in git at `8caefafe`.

## The idea

Violetto types letters that other people dictate. You sit at her machine and learn that job. The machine takes an answer, holds your place and keeps a record. When it isn't needed, it gets out of the way.

There are two kinds of screen:

- **At the machine:** the welcome page, Today, a lesson, a review and the finished page. The painted typewriter fills the window and the sheet in its roller is the screen.
- **Away from the machine:** every other page. The sheet has left the roller. Paper carries what you read, navy enamel holds the tools, and brass marks where they meet.

## Files

| File                            | Owns                                                                                                                                                                           |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/tokens.css`                | Every colour, shade, face and easing, day and night. Nothing else holds a raw colour, apart from the black in masks and the painted shadow colour that `Machine.tsx` measures. |
| `src/base.css`                  | Shared element rules, in `@layer base`, so the files below always win                                                                                                          |
| `src/machine/machine.css`       | Today, lessons, reviews and the finished page                                                                                                                                  |
| `src/pages.css`                 | Every other page                                                                                                                                                               |
| `src/jlpt.css`, `src/watch.css` | The exam room and the media room, loaded with their pages                                                                                                                      |
| `src/machine/geometry.ts`       | The camera: where the painting, sheet, Violetto and her words sit at any window size                                                                                           |

Edit the file that owns the part. Don't add an override file.

## Colour

A colour has one job.

- **Ink** is for reading. **Soft** is for the second line. **Pencil** is for work done with help.
- **Blue** is what you can press, and what is chosen.
- **Red** means a correction or the wax seal. Nothing else is red.
- **Good** (green) means right, finished or earned.
- **Brass** is a fine edge on enamel and the marker under the current tab.
- **Night** is enamel: the bar, page headings, tool panels.

Night mode is the same desk by lamplight, not an inverted page. The paper turns navy, and the machine has its own painted night set in `public/machine/night/`, baked from the day art by `scripts/night-machine.py`. Primary buttons take dark ink on pale blue.

## Type

Shippori Mincho sets headings and all Japanese. Source Sans 3 sets the interface. There is no third face. Headings are upright, sentence case, and never italic.

- Nothing visible is under 14px. Secondary lines are 16px or more. Reading text is 18px on phones and 20px on desktops, growing on very wide windows.
- Prose stops at about 74 characters a line, which is `60ch` in Source Sans 3.
- A button says one line at any width from 320px. Shorten the words before shrinking the type.
- Readings sit over kanji only. Romaji is support that can be taken away.
- Japanese may break anywhere. Phrase breaking is for short headings only: the browser runs a phrase wider than its box off the page.
- English inside a Japanese line keeps the interface face.

## At the machine

- **One sheet, one line, one button** on arrival. The button is the unfinished lesson, then a short review when memories are due, then the next lesson. Scrolling feeds the sheet up to the rest of the day.
- **Kana questions** are answered on the painted keys. For everything else the camera moves in and the machine becomes a strip.
- **Check and Continue share one fixed place.** Keys 1 to 4 choose, Enter checks and continues.
- **Honest ink.** Alone: dark ink. With help: pencil. Missed once, then right: red and "corrected". Missed twice: a dashed line and "for review". Each mark also has a word.
- Only the first answer to a question is saved as evidence. A corrected second try is never counted as unaided.
- Readings, a hint, a transcript or a shown answer all count as help, and the help key says "counts as helped" before you press it. It lifts after 2.6 seconds. The answer never gives itself away.
- A listening question can't be answered until its recording has started. With sound off it can be read instead and is saved as reading.
- On a sheet in a window 1101px or wider, a text or a conversation stands beside its question, and each side scrolls on its own. A conversation gets the wider side and balanced lines, so no ending is left alone on a row. A line breaks between its sentences before it breaks inside one. Once its last question is done, "Show the meaning" adds the romaji and the English to the lines that are already there. A conversation not yet read shows who speaks and a blank line for each turn, so asking for the words writes into room that is already there. Narrower, it is one column.
- Whatever an answer will add has its room from the start.
- Violetto's retry lines match the moment: while the answer is hidden she never mentions it.
- Nothing on the sheet moves when an answer is checked. Keep room for the reply before it arrives.
- **Finishing:** the page comes out of the roller, folds in three, goes into the envelope and gets the seal. Nothing ever waits for it.

Violetto stands on the machine. Her line is written on the wall above her. Where there is no room (phones in a lesson, narrow windows) it is a slip that opens when she is pressed.

**Welcome** is the first page in the same machine. When the form is done the machine stays mounted and the camera draws back to Today. The welcome page is always the day version.

**Short windows** (`data-low`, decided by `isLow()` in `geometry.ts`) have no room for the painted keys. The answers move onto the sheet and the button into the machine's strip. Check 740x530 and 667x375 after touching the lesson layout.

## Away from the machine

- The painted wall sits behind every page, darkened by `--tw-veil-wall`. No text sits straight on it, except the cream footer line. Loading, empty and error states go on paper too. A page that fails to load keeps the bar, so every other page still opens.
- An ordinary section heading is plain ink. Only a page's own title sits on enamel with the brass edge.
- A list longer than one level is a drawer per level, closed until opened. Kanji also has a search field.
- `.pg-sheet` is paper. `.pg-cloth` is navy enamel with a brass edge. A page is made of these two and nothing else: no cards inside cards.
- `.page-heading` is enamel laid over the top of the page's sheet.
- `.two-leaves` puts two related things side by side. `.numbered` is a row you can open. `.measure` is a progress line.
- Chosen rows are lit paper with a one-pixel blue edge. There are no side stripes.
- Kana, dictionary entries and word meanings open beside the list from 1021px, and in place or in a dialog below that.
- Course library: seven tabs on a file cover. Read: kana as brass-rimmed keys, with a small mark for not met, met, recognised and secure. Progress: a ledger facing the postmark album. Settings: a directory, a form and a board of switches.

## Navigation

The bar is 64px, 54px on phones. Destinations that don't fit move to More. Phones have a bottom bar with Today, Course, Read, Listen, Speak and More. Lessons and timed exams hide navigation and show Leave, sound and a ruler of progress. Keep the skip link, the named icon buttons and the restored focus after a dialog. When a view is replaced, `src/focus.ts` sends the focus to the new heading, or back to what opened the lesson. `scroll-padding` keeps a focused control clear of the bars. In a lesson the question comes before the painted keys in tab order.

## Motion

Out is `cubic-bezier(.23,1,.32,1)`, move is `cubic-bezier(.77,0,.175,1)`. Only transform and opacity move. Two exceptions: the struck answer uncovers with `clip-path`, in steps, and the finished page folds by turning its thirds (`--fold`).

| What                          | Time                              |
| ----------------------------- | --------------------------------- |
| Typebar                       | 45 ms up to the paper, 90 ms back |
| Painted key under your finger | 200 ms back up                    |
| Line feed                     | 130 ms                            |
| Help                          | 160 ms                            |
| Page change                   | 12px up in 200 ms                 |
| Camera                        | 260 to 420 ms                     |
| Opening a letter              | seal 120 ms, sheet 360 ms         |
| Fold and seal                 | about 900 ms, skippable           |

State is saved first, and the picture follows. A new action always wins. With reduced motion everything shows its settled state. Settings has switches for playful touches and answer sounds.

## The daily post

Seven stamp slots from Monday to Sunday, and a weekly goal of 3 to 7 days. A day with real work gets that month's stamp and a dated cancellation. Missed days are plain slots, never red. After three days away the desk offers five familiar words, never a backlog. The words never speak of loss, guilt or a streak to protect.

## Violetto and the name

Her drawn art, 24 poses, persona and recorded voice don't change. Poses come from the two atlases through `Mascot`, `poseStyle` and `applyPose`. She never covers an answer. The folded-arms pose is never used for a correct one. The writing logo (`public/brand/`) is used at the welcome. The bar sets the name in Shippori Mincho.

## Never

- Text baked into art, glow, particles, or anything floating over the page.
- Waiting for an animation before the next action.
- Red for anything but a correction or the seal.
- Calling a finished lesson, a level or a postmark proof of fluency.
- Removing a feature in a redesign. Check `PARITY.md` first.
