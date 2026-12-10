---
name: diagrams
description: Make diagrams in Frances Coronel's design system (Latina Essential, dark teal and raspberry on warm neutrals, Lucide icons) as 2x PNGs that work in GitHub light and dark mode and read well on a phone. Use for README diagrams, architecture overviews, request flows, step-by-step explainers and hero images, or whenever Frances asks for a diagram, flowchart, "how it works" visual or architecture picture.
---

# Diagrams in Frances's style

You write the diagram as a small HTML file using the classes in `assets/diagram.css`. Then `scripts/render.mjs` adds the brand fonts, styles and Lucide icons, checks the result and screenshots it to a 2x PNG with transparent corners.

## Setup (once per machine or session)

1. Install the pinned dependencies (Lucide icons and the Figtree fallback font):
   `npm ci --prefix <skill dir>`
2. Playwright and Chromium must be installed. They are preinstalled in Claude Code cloud sessions; do not reinstall them there. On a Mac, run `npm i -g playwright && npx playwright install chromium`.
3. **Fonts.** Latina Essential is licensed. It lives only in the design system artifact "Frances Coronel Design System" (`e5bef3ce-82a4-4330-afe8-fbf3d7bdbb9e`). Fetch these four files with the Artifact tool (`action: read`, `paths`) into a scratch folder outside any repo:
   `project/fonts/LatinaEssential-Light.otf`, `-Medium.otf`, `-Bold.otf`, `-Heavy.otf`.
   Pass that folder as `--fonts <dir>`, or set `LATINA_FONTS_DIR` (⚙️ config). On Frances's Mac, where the font is installed, you can skip this step: the script picks up the installed copy. **Never commit the font files.** Bake them into PNGs only. If no copy is found, the script falls back to Figtree and says so. Use the fallback only for drafts, or when Frances can't reach the artifact.

## Workflow

1. **Decide what the picture must show.** Name the one idea and the reader (usually someone skimming a README on a phone). Cut anything that doesn't serve that idea. Keep it to about 12 boxes or fewer, at one level of detail.
2. **Pick a layout.** Copy a template from `templates/`:
   - `flow.html`: numbered vertical steps (a request, a user journey, a setup guide).
   - `stack.html`: architecture top to bottom (client → feature band → external service).
   Always keep it vertical. Wide left-to-right flowcharts become unreadable on a phone.
3. **Write the alt text first**, in `<meta name="description" content="...">` at the top of the file. Give the title, then every step or block in order, with its labels and what connects to what. Someone who can't see the image should learn everything it shows.
4. **Fill in the content** with the components below. Follow the voice rules.
5. **Render:**
   `node <skill dir>/scripts/render.mjs diagram.html out.png --fonts <dir> --preview`
   The script exits 1 and writes nothing if a check fails. Fix every `✗` and consider every `!`.
6. **Look at it.** Open `out.png` and `out.preview.png` (phone width, on GitHub light and dark). Check for awkward line breaks, orphaned words, uneven spacing and anything cramped at 390px. Fix it and re-render. Do at least one look-and-fix pass.
7. **Deliver.** Send Frances the preview image, not a file path: she is often on her phone. Give her the PNG, the alt text and the `<img>` snippet the script prints. In READMEs use `<img src="..." alt="..." width="900">`.

## Components (`assets/diagram.css`)

| Class | Use |
|---|---|
| `.diagram` | The root. One per file. A 900px warm card (`#f6f2f0`), radius 28px. |
| `.eyebrow`, `.title`, `.lead` | Raspberry label, Heavy 800 title, Light 300 subtitle. |
| `.card` | White block with a warm hairline border and a soft teal shadow. |
| `.node` > `.node-icon` + `.node-title` / `.node-sub` | An icon tile plus a label. Tile tints: default linen, `.gold`, `.blue`. Add `.round` for circles. |
| `.pills` > `.pill` | Small labels: clients, options, facts. Put a logo or icon first. |
| `.connector` | Vertical line between blocks, with an optional `.pill` label and `.arrow`. |
| `.band` | Dark teal (`#253137`) feature band for the main system. Use `.band-head` and `.band-title`. |
| `.chain` | A vertical list of `.node`s joined by a line (works in a band or a card). |
| `.node-icon.alert` | Raspberry ring on a band, for the step where things can stop. |
| `.steps` > `.step` > `.step-num` + `.step-body` (`.step-title`, `.step-text`) | Numbered flow. |
| `.terminal` (`.hl` for lime) | Code in the terminal motif: `#0c474f` with `#95c753`. |
| `.grid-2` > `.status.ok` / `.status.err` | Success and error outcomes, side by side. |
| `.badge.ok` / `.badge.err` | Inline outcome pill. |
| `.env` > `.env-head` + `.env-row` | Env var list. Every row ends in `.tag-confidential` or `.tag-config`. |
| `.chat` > `.bubble` (`.reply`) + `img.avatar` | Chat messages. |

Icons: `<i data-lucide="key-round"></i>`, using any name from lucide.dev/icons. Icons inherit the text color and size.

Company and tool logos: `<i data-brand="vercel"></i>`, using a slug from simpleicons.org (Simple Icons, CC0, 3,400+ logos). They sit wherever a Lucide icon would, such as in pills, node tiles or band titles.
- By default a logo is one color and follows the text, which keeps the palette calm. Add `data-color` (`<i data-brand="claude" data-color></i>`) to use the brand's own color, at most once or twice per diagram.
- Some brands asked Simple Icons to remove their logos, including Slack, OpenAI and Splitwise. For those, use a plain text pill, or a Lucide icon that describes the thing (`message-square` for a chat app). The script fails and names any missing slug.
- Follow a project's own logo rules. For example, splitwise-mcp says never to use the Splitwise logo. Logos are trademarks: use them only to name the tool, never to suggest the company endorses the project.

Memoji: only `memoji-smile.png`, as a chat avatar. Fetch it from the design system (`project/assets/Memojis/memoji-smile.png`) next to the HTML file, and don't commit it to public repos. Never use the laptop memoji: it shows an Apple logo.

## Design rules

- **Color.** Raspberry `#ca2e55` is the only accent: the eyebrow, rings, small highlights. **Never put raspberry text on dark teal** (2.6:1). On a band, raspberry is a ring or a fill. Errors use red-100/red-700. Success uses a light green (`--green-50`) with green-700; the design system's green-100 gives only 4.4:1. Keep secondary hues (gold, blue) to icon tiles.
- **Contrast.** Every text must reach 4.5:1 against what's behind it. The script checks this. `--fg-muted` fails on linen (3.8:1), so keep muted text on white or the warm background.
- **Shape.** Rounded everything: cards 14–22px, pills fully round. Shadows are soft and teal-tinted. No gradients, no neon, no colored left-border cards.
- **Type.** Latina Essential: Heavy 800 titles, Bold 700 labels, Medium 500 pills, Light 300 body. Text is 20px or larger (it ends up about 9px tall on a phone). Sentence case. Uppercase only for the eyebrow and env tags.
- **Light and dark mode.** The card's corners are transparent and the card brings its own background, so one PNG works on both GitHub themes. Don't make dark-mode variants unless Frances asks.
- **Size.** 900px wide (1800px PNG). Ideally under about 1.6× as tall as wide. If it's taller, split it into two diagrams.

## Voice

- No exclamation marks. The script fails on them.
- Emoji only as end-of-line punctuation, at most one per line, from her set: 🦄 👩🏽‍💻 🚀 💛 🎤 💬 🐾 🌉 🇵🇪. Most diagrams need none.
- Name things the way a reader would, not the way the system is built. Use plain verbs and active voice.
- **Env vars:** whenever one appears, label it 🔒 confidential or ⚙️ config. In the diagram, use `.env-row` with `.tag-confidential` or `.tag-config`. Do the same in any prose you write about it.

## Mermaid, if asked

Prefer this skill's PNGs. If Frances wants diagram source that stays editable on GitHub, write Mermaid with YAML frontmatter (`config:`), not a `%%{init}%%` directive. Quotes inside an init directive silently disable the whole theme. Put `fontFamily` at the top level of `config`, not under `themeVariables`, or it falls back to Times. Never set `actorTextColor` to white, because actor labels disappear in light mode. GitHub ignores custom fonts and fixes a custom theme to one mode, so expect it to look off-brand in one of the two themes.
