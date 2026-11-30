# Front Desk reference kit (INTERNAL ONLY, NEVER DEPLOY)

This folder holds sections copied from other companies' websites (Guesty, DoorLoop, Hospitable)
so we can study and build from them. Their code, images, fonts and wording are copyrighted.

**Rules**

- This folder lives only on the `frontdesk/reference-kit` branch. Never merge that branch into
  `staging`, `main` or any branch that gets deployed, and never open a PR from it.
- Nothing in here may be imported by `apps/web` or `apps/mobile`. It sits outside both on purpose.
- Before any Front Desk page goes public, every line of borrowed CSS, markup, wording, image,
  logo, mascot and licensed font must be replaced with our own. The pages on
  `frontdesk/site-v1` are rebuilt in our own Tailwind code and only use this kit as a visual guide.
- Do not share links to these files outside the team.

**What is here**

- `index.html`: open this in a browser to see every extracted section.
- `sections/NN-name/source--block/`: one folder per extracted section, numbered to match the
  page plan (section 5 of the handoff doc). Each has:
  - `component.html`: the section on its own, with the original CSS (scripts removed)
  - `structure.html`: just the HTML structure
  - `used.css`: only the source CSS rules that apply to this section
  - `computed.json`: computed styles for each element
  - `tokens.json`: fonts, sizes, colors, radii, shadows and spacing it uses
  - `motion.json`: transitions and animations found on its elements
  - `copy.md`: their wording, verbatim
  - `assets.json`: the images and videos it uses
  - `screenshot.jpg` (live page), `standalone.jpg` (our local copy, to check it matches)
  - `behavior.webm`: a recording of the live section scrolling in and reacting to the mouse
- `pages/<page>/`: the full capture of each source page (HTML, CSS, fonts, images, screenshot).
- `tools/`: the capture scripts (ours). `sections.json` lists what was pulled from where.

**How it was captured**

Playwright driving Chrome, on 2026-11-30. REA (the official `rea-agents` package from
morluto/rea) was tried first and works, but its website tools analyse scripts and network
traffic. They do not extract page sections, so it was used only to confirm how each site is built:
Guesty is Next.js with CSS modules, DoorLoop is Webflow, Hospitable is Framer.
