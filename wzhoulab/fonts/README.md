# Typography assets

The UI stack is `'Lato', 'Noto Sans SC', sans-serif`:

- **Lato** (Latin/digits): the existing locally served WOFF2 files in
  `web/assets/fonts/lato-*.woff2`; licence text in
  `web/assets/fonts/Lato-OFL.txt` (SIL OFL 1.1).
- **Noto Sans SC** (Chinese): self-hosted variable WOFF2 subsets in
  `web/assets/fonts/notosanssc/`, generated from Google Fonts
  `Noto+Sans+SC:wght@100..900` (v41). The 101 `@font-face` blocks carry
  `unicode-range` values, so browsers download only the subsets needed for
  rendered text. No font CDN is used at runtime. Licence text in
  `web/assets/fonts/notosanssc/OFL.txt` (SIL OFL 1.1; upstream Noto CJK
  copyright notices included).
- The generated CSS lives in `src/scss/_notosanssc.scss`; the shared UI
  stack and AG Grid font variable live in `src/scss/_wzhoulab.scss`.
- User-authored rich text, code, sequences and editors keep their explicit
  font-family declarations; the UI stack is not applied with `!important`.

## Experiment sharing PDF (Arial)

The sharing PDF prefers **Arial** for Latin text (regular, bold and italic).
Arial binaries are proprietary and are **not committed** to this repository.
For a deployment that needs the Owner-requested Arial rendering, place
licensed copies in `web/assets/fonts/`:

- required: `arial.ttf`, `arialbd.ttf`
- optional: `ariali.ttf`, `arialbi.ttf`

The PDF controller registers these as the internal family `wzhubarial` only
when the regular and bold files are readable. Without them the PDF falls back
to DejaVu Sans (the accepted earlier rendering) and does **not** claim Arial.
The local Dev container has been provisioned from the host's licensed Windows
fonts for the current review PDF; those files are deployment-local and are not
part of the Git tree.

CJK fallback remains Sun-ExtA/Sun-ExtB, which keeps Chinese text readable when
Arial lacks glyphs. Representative Greek, `µ`, `°` and arrow characters are
covered by Arial in the verified PDF.
