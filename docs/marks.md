# Orbilark identity

The [lark and sun](../public/orbilark.svg) identify the product in the header, chat and browser tab. Keep the silhouette and cream wing together. Use **Orbilark** for the dashboard, **Ask Orbilark** for its integrated assistant and **Orbilark Atlas** for the standalone chatbot. The [dusk panorama](../public/dusk.webp) puts the sun at 79% of its width and leaves dark sky on the left for text. Check the crop at 320px and on a wide display after editing.

Freelance pairs the [daybreak panorama](../public/daybreak.webp) with a teal accent. The lighthouse distinguishes the project catalog from Jobs. Both applications include Noto Sans SC as a locally served fallback for Chinese project titles. Use Manrope at weight 800 for the wordmark and headings, with DM Sans for forms, descriptions and job metadata. The fonts ship locally. The dashboard [stylesheet](../src/style.css) and [Atlas stylesheet](../rag/src/style.css) keep their own variables so each build is portable.

| Color | Use |
| --- | --- |
| `#221733` | Main text and dark surfaces |
| `#6542ce` | Selected navigation, primary buttons and links |
| `#ff804d` | Sun and display accents |
| `#f7f7fb` | Workspace background |
| `#666078` | Secondary labels on light backgrounds |

Use explicit text for eligibility, stage and salary. Keep focus rings visible, honor reduced motion and avoid relying on color to indicate status. When replacing the two master assets in `public/`, copy both to [the Atlas public directory](../rag/public/) before building. Compare the copies with `git diff --no-index public/orbilark.svg rag/public/orbilark.svg` and `git diff --no-index public/dusk.webp rag/public/dusk.webp` in a combined checkout. The daybreak image belongs to the dashboard only.

## Appearance and presentation

Use the [palette](../src/palette.css) for workspace and presentation surfaces. Dark mode separates the canvas, panels and raised controls with `#12121d`, `#1c1c2b` and `#262638`. Use `--primary` for text and `--solid` for filled buttons with white labels. Freelance keeps a teal accent in both modes.

The [startup script](../public/theme.js) resolves Light, Dark or System before the first paint. The [appearance picker](../src/Appearance.tsx) changes modes. A browser stores `orbilark.theme` per origin and shares changes across its tabs. Blocked storage leaves a session choice usable on the current page. The dashboard and Atlas usually run on different ports and can have different choices. The dashboard browser export excludes appearance.

Atlas ships its own copies of `public/theme.js`, `src/Appearance.tsx` and `src/appearance.css`. Mirror changes into `rag/` and run [theme tests](../tests/theme.test.ts) with `npm test`. Check light and dark at phone and desktop widths, including chat, sources, tracker, filters and details. Confirm Escape returns focus to the picker, and change OS appearance while System is active. Verify [the static demo](operations.md#publish-the-presentation-site) separately using only fictional listings.

## Employer marks

The [local mark set](../src/brandMarks.ts) identifies employers alongside their names. SVG paths use a 24 × 24 view box and a single fill color. No image requests are needed. Match names against the [employer list](../server/employers.ts) and check the rendered shapes when updating paths.

[Simple Icons 16.41.0](https://www.npmjs.com/package/simple-icons/v/16.41.0) supplied unchanged paths and colors for Canonical, ElevenLabs, GitLab, Grafana Labs (Grafana), Linear, Monzo, n8n, Notion, PostHog, Railway, Render, Stripe, Supabase, Vercel, Wikimedia Foundation and Zapier. Its [CC0 dedication](https://cdn.jsdelivr.net/npm/simple-icons@16.41.0/LICENSE.md) covers the collection. [Individual rights](https://cdn.jsdelivr.net/npm/simple-icons@16.41.0/DISCLAIMER.md) still apply. The [package metadata](https://cdn.jsdelivr.net/npm/simple-icons@16.41.0/data/simple-icons.json) attributes the [Canonical mark](https://design.ubuntu.com/resources) to Canonical under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).

The remaining six paths are monochrome adaptations of employer assets checked on 13 December 2026. [Ashby](https://www.ashbyhq.com/icon.png), [CI&T](https://lever-client-logos.s3.us-west-2.amazonaws.com/bd60685b-4d32-480d-b133-37e7461f528d-1723638822495.png) and [Oowlish](https://www.oowlish.com/images/logo/oowlish-favicon.png) use traced foregrounds. [JumpCloud](https://jumpcloud.com/wp-content/themes/jumpcloud/assets/images/logos/jumpcloud-logo-tm-oceanblue.svg), [Saviynt](https://saviynt.com/hubfs/favicon.svg) and [Veeva Systems](https://www.veeva.com/wp-content/themes/veeva2015/assets/veeva-2024/veeva-logo-white.svg) use the symbol from the original SVG.

Marks belong to their owners. No affiliation or endorsement is implied. Review brand permissions before public distribution. Remove an entry to use the initials fallback.
