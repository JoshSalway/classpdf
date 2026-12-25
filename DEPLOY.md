# ClassPDF - build & deploy

ClassPDF is a rebranded distribution of
[BentoPDF](https://github.com/alam00000/bentopdf) (AGPL-3.0). It is a 100%
client-side PDF toolkit - no server, no uploads, no tracking of file contents.
Upstream LICENSE and attribution are kept intact.

## AGPL-3.0 compliance (public repo)

The source is published in the **public** repo
[JoshSalway/classpdf](https://github.com/JoshSalway/classpdf), and every page
footer links to it ("Source code") alongside a "Built on BentoPDF · AGPL-3.0"
attribution line. That satisfies AGPL-3.0 §13 (network users can obtain the
Corresponding Source) with no per-deploy archive step.

## Rebrand config (build-time env vars)

The upstream project supports white-label branding via env vars, so the rebrand
is mostly config rather than code edits:

```
VITE_BRAND_NAME=ClassPDF
VITE_FOOTER_TEXT=© 2026 ClassPDF. Free, private, browser-based PDF tools.
SITE_URL=https://classpdf.com     # used by the sitemap generator
```

These are also written to `.env.production` (gitignored). Because the build's
Handlebars/`define` step reads `process.env` directly (not Vite's `.env`
loader), **export them in the shell before building**:

```bash
export VITE_BRAND_NAME="ClassPDF"
export VITE_FOOTER_TEXT="© 2026 ClassPDF. Free, private, browser-based PDF tools."
export SITE_URL="https://classpdf.com"
npm ci
npm run build     # outputs static site to dist/
```

Additional hard-coded branding (title, meta, OG/Twitter tags, canonical URL) is
in `index.html`; PWA name in `public/site.webmanifest`.

## Analytics (GA4)

The live site uses GA4 property `G-KCJP827K0J`. The ID is public (it is in every
page), but it must be set for each build, or the live site stops counting visits:

```bash
export GA_MEASUREMENT_ID=G-KCJP827K0J
```

`scripts/inject-analytics.mjs` runs as part of `npm run build` and adds the gtag
snippet to every built page. Forks that do not set the ID load nothing.

## Updating from BentoPDF

```bash
./scripts/sync-upstream.sh
```

It merges the latest BentoPDF on a new branch and resolves conflicts that are
only the brand name. Resolve what it lists, then run the build and the tests
(Node 22) and open a pull request. Read the new release notes for tools that
moved: add old addresses to `public/_redirects`.

## ChalkBee links

`src/partials/footer.html` has a ChalkBee card, and blog posts in `blog/posts/`
link to matching ChalkBee pages. Tag every link with `utm_source=classpdf`.

## Deploy to Cloudflare Pages

```bash
# 1. Build (see env exports above, including GA_MEASUREMENT_ID)
npm run build

# 2. Drop the two >25 MiB LibreOffice binaries (Pages per-file cap)
rm -f dist/libreoffice-wasm/soffice.wasm.gz dist/libreoffice-wasm/soffice.data.gz

# 3. Deploy (first time only: create the project)
env -u CLOUDFLARE_API_TOKEN npx wrangler pages project create classpdf --production-branch=main
env -u CLOUDFLARE_API_TOKEN npx wrangler pages deploy dist --project-name=classpdf --branch=main --commit-dirty=true
```

Custom domain (classpdf.com) is a zone/DNS action done in the Cloudflare
dashboard once the domain is registered.

### Known limitation: LibreOffice Office->PDF converter

`public/libreoffice-wasm/soffice.wasm.gz` (47 MiB) and `soffice.data.gz`
(27 MiB) exceed Cloudflare Pages' 25 MiB per-file limit, so they are **excluded
from the Pages deploy**. Every other tool (merge, split, compress, image<->PDF,
etc.) works; only the LibreOffice-backed Office-document conversion tool will
fail to load its engine on the hosted site.

To restore it later: host those two files somewhere without a 25 MiB cap (e.g.
an R2 bucket or another CDN) and point `src/js/utils/libreoffice-loader.ts`
(`LIBREOFFICE_LOCAL_PATH`) at that base URL. The files ship via the
`@matbee/libreoffice-converter` GitHub releases (git-LFS).
