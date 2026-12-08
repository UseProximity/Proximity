# Page Override: Find Your Place

> Rules in this file extend/override `design-system/MASTER.md` for the Find Your Place tab only. Everything not mentioned here follows the Master directly.

**Scope:** `apps/mobile/app/(tabs)/find-your-place.js`, `apps/mobile/src/components/findYourPlace/*`.

**What it is:** the mobile version of the website's Find Your Place (`/find-your-place`), which replaced the chat-style Matchmaking on 2026-11-10. The questions, options, wording and rules come from the website and from `@proximity/shared` (`findYourPlace/options.js`); this file only covers how they are laid out on a phone.

**Why this gets an override file:** it is a stepped flow (five one-question screens, an open question, then the matches) with a fixed header and footer around a scrolling page, unlike the list/detail/form screens the Master describes.

---

## Flow

1. **Five question screens**, one question each: group size, max rent, lease length, move-in, commute. The flow opens straight on question 1; there is no intro screen. The commute follow-up (about the slowest mode picked) appears under the commute question on the same screen, the only screen with two questions. Above each question sits a `primary` eyebrow, "Question N of 5" (`text-xs`, semibold, uppercase).
2. **Page 2**: the same eyebrow pattern ("Last step, optional") over its headline, with Skip on the right.
3. **Matches** (see below).

A run restored from the saved file on page 1, or prefilled from the profile, opens on the first question still needing an answer (question 1 if all are answered); a run saved on page 2 or the matches reopens there. Start over returns to question 1 with empty answers.

There is no auto-advance when a chip is tapped: the student moves on with Next.

## Layout

- **Header** (fixed, `border-gray-100` bottom hairline): the Proximity mark (`ProximityLogoMark`, 20px, brand red) on the left, a thin progress bar (4px, `gray-100` track, `primary` fill, fully rounded, no number), and "Start over" (`text-xs`, `textSecondary`) on the right. Start over keeps its place and is invisible until there is something to clear.
- **Progress bar:** follows navigation, never answers. It is empty on question 1, each Next moves it on by a fifth of 80%, page 2 sits at 80%, and it fills on "Show My Matches". Back moves it back the same way. Answering a question does not move it.
- **Body:** a scroll view with 16px padding. Each page and each question starts at its top. The commute follow-up scrolls into view when it appears.
- **Headlines:** each question is a `text-xl` (20px) bold `textPrimary` headline with its answers below; the commute follow-up uses the smaller `base` semibold style. Page 2's headline matches the question headlines.
- **AI notice** (page 2, until the user agrees): a soft amber card (`amber-50` fill, `amber-200` edge, `amber-900` text, `container` radius) directly above the footer, saying that answers and anything typed go to Anthropic, with a primary "I agree" `Button`. No search starts before that tap; trying one shakes the card. Once agreed it never shows again for that account on that device.
- **Footer** (fixed, `border-gray-100` top hairline): the back action on the left ("Back", or "Edit Preferences" on the matches page; none on question 1), the forward action on the right ("Next", or "Show My Matches" on page 2). Back from page 2 returns to question 5. Next is disabled until the question on screen has a valid answer; on question 5 it opens page 2, or the first unanswered question if one is still missing. Footer buttons are pills (40px high): primary is `primary` fill with white text, disabled is `gray-200` with `textMuted` text, secondary is `gray-100` with `gray-700` text.
- **Fix answers** (the matches page's invalid-answers error) returns to the first unanswered question, or question 1.

## Answers

- Every answer is the canonical `Chip` (`src/components/ui/Chip.js`): red fill when selected, white with a grey edge when not. "No Preference" uses the `muted` tone (grey) and turns red when selected.
- Typed answers (rent, the exact size of a 5+ group, an "Other" lease length) are pill-shaped number fields (40px high), with a red edge and red text once they hold a value. They follow chips in the same wrapping row. What is typed stays when the student moves between questions.
- "Other" move-in opens a bottom sheet listing the next 18 months (top corners at `container` radius). The chip then shows the chosen month.
- Page 2's text box uses `control`-plus radius (`rounded-2xl`), `surface` background, and grows to a fixed maximum before it scrolls. Prompt rows sit under it, separated by `border-gray-100` hairlines, each with its label above its chips.

## Matches

- One column of cards, each following the Browse `ListingCard` treatment (photo on top at 16:9, `container` radius, `border-gray-100`, heart on the photo), then the reason in `text-sm` `gray-700` and any caveat in `text-xs` red. The card ends with an outlined red "Contact" pill and the rating.
- While the search runs, four grey skeleton cards sit under "Finding your top matches...". The set is shown together once every listing has loaded, or after 2.5 s.
- "Browse All N Matches" is an outlined red pill under the heading.
- Error and empty states are a title (`text-[15px]` semibold) and a line of `textSecondary` text, with one primary `Button` (or the outlined Browse pill for the empty state).
