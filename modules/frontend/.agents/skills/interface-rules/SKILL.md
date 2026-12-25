---
name: interface-rules
description: The human's rules for every interface and design - text, amount of interface, layout, behaviour, consistency and process. Load it before writing, changing, specifying or reviewing anything a person sees (a screen, a component, a page, a mockup, an interface text, a template, a stylesheet) and before accepting that work as orchestrator. Not for backend work.
---

# Interface rules

For whoever designs, writes and reviews anything a person sees. Each rule has a number so that a report can name it.
Where another design skill (such as `impeccable`) says otherwise, these rules win.

## Who does what

- **Proposal and design**: texts, views and states follow the rules from the start. A rule that cannot be kept is a
  question to the human, not a quiet exception.
- **Writer**: reads all of it before the first line, checks captures of each view against it at the width of a 14 inch
  laptop and at narrow widths, and reports each rule not kept, with its reason.
- **Reviewer and verifier**: goes through the numbers one by one with the captures in sight, not only the code. A broken
  rule with no recorded reason is a finding.
- **Orchestrator**: puts this skill in the prompt of each of them, looks at the captures itself before accepting, and
  takes each change to every page of the same level (C1).

## What wins over a rule

1. **What the person must see to decide or to stay safe.** Where data is sent, what it costs and what cannot be undone
   stay on the page, in plain sight: never in a popover (T3), never behind "Show more" (B2), never left out (T1).
2. **Accessibility.** A popover also opens on press and by keyboard, not only on hover. Colour never carries a meaning
   alone. A logo has its name as text for those who cannot see it.
3. **What the human approved in this project** (its design docs, an approved drawing, a recorded decision) stays until
   they change it. It is no licence for anything new of its kind.

Any other clash, or a doubt about which one applies, goes to the human.

## Text

- **T1** Remove all text the person does not need to act. Do not explain at length, above all in secondary labels.
- **T2** Use words customers understand, and one term per concept on each screen. No code detail or technical jargon
  gets into the interface.
- **T3** Useful but secondary explanations go in a popover, not on the page as secondary labels or long blocks of text.
- **T4** Show each piece of data once per page.
- **T5** An input has one label. No secondary label, except to show an error.
- **T6** Write clear, literal text. No slogans, no clever titles, no sentences of the form "X, not Y".
- **T7** A button names its exact action ("Create X", not "Submit").
- **T8** No eyebrow labels above titles, no zero-padded numbering ("01", "02"), no text in all capitals.
- **T9** Never join words with separator characters (`word · word`, `a | b`). Use a layout that adapts to the content.

## Less interface

- **I1** As minimal as possible without overdoing it. A page never looks crowded nor overwhelms with text or controls.
- **I2** Remove low-value data: counts and timestamps nobody needs, KPI cards, share bars, unless the person can act on
  them.
- **I3** As few borders as possible, and never one inside another.
- **I4** Never a coloured left border as decoration.
- **I5** A badge only marks an exception the person must notice, never the default case nor ordinary metadata.
- **I6** Colour only carries meaning.
- **I7** No glows, gradients, pulsing dots or decorative icons.
- **I8** Never `IconSparkles` nor any sparkles icon. Choose the icon that fits the meaning.
- **I9** Hide a section that does not apply. Show an empty state with a call to action only when the person can add
  what is missing.

## Layout

- **L1** Proximity: related elements sit together, and larger gaps between groups make the pauses of the page.
- **L2** Each control sits beside what it changes.
- **L3** The main content is above the fold on a 14 inch laptop, and narrow widths are checked.
- **L4** Each view has one dominant element.
- **L5** Use the page's shared container. Inside it, use the full width before wrapping or truncating text, and add no
  extra maximum width to text.
- **L6** Align precisely, and give controls of the same level the same size.
- **L7** No layout shift: reserve room for loading, hover and selected states, and never change the font weight on
  selection.

## Behaviour

- **B1** The whole row is clickable, with a visible cue before hover.
- **B2** Show a summary first, and cap long lists with "Show more".
- **B3** One skeleton that matches the final layout. Never chain skeletons, and never flash an empty state while loading.
- **B4** One filled primary button per view.
- **B5** Never a modal inside a modal. Find or propose another mechanism.
- **B6** Tabs and filters live in the URL, so a view can be shared and survives a reload.

## Consistency

- **C1** Reuse the existing component, and apply each change to every page of the same level.
- **C2** Pages are simple but not bland, with one strong visual anchor.
- **C3** Logos instead of words where possible, for brands, dependencies and integrations.
- **C4** A monospaced font only for literal machine text (code, commands, identifiers) and the existing button and badge
  themes. Options of selects and menus use the body font.
- **C5** Charts use straight lines and square marks. Isolated points are always shown.

## Process

- **P1** For a large redesign, draw about three structurally different options in the design tool and wait until the
  human picks one before writing code.
- **P2** Look at Mobbin or an alternative for inspiration and good practice.
- **P3** Critique your own screen and remove more before showing it.
- **P4** When removing interface elements, also remove the infrastructure and dead code they leave behind.
