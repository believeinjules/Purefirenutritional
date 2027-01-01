# Template — bioregulator regulatory documentation package

Copy this structure for each product. Folder: `/workspace/pure-fire-regulatory-docs/<product-slug>/`.

## Folder layout

```
<product-slug>/
  README.md
  originals/                  original images or scans, unchanged
  01-<document-short-name>.md
  02-...
  <product-slug>-dossier.pdf  each original beside its English translation
  pepita-sources.json
  pepita-sources.md
  comparison-site-and-pepita.md
```

## Each document Markdown file

1. Document title, number, date.
2. Evidence class — exactly one of:
   - Regulatory registration
   - Manufacturer's registered usage instructions
   - Patent documentation
   - Preclinical research
   - Human clinical evidence
3. Path to the original image.
4. Boundary note: registration or patent ownership is not proof of clinical efficacy, FDA approval, or authorization outside the issuing jurisdiction.
5. Russian transcription, line by line, with `[illegible]` or `[?]` where the image cannot be read.
6. English translation.
7. Verification table: item, text on the image, registry value, source URL, result (confirmed / not confirmed / could not check).
8. Flags: illegible, ambiguous, or unverifiable items. Do not fill gaps.

## Registries to try

- EAEU / Rospotrebnadzor state registration: `https://fp.crc.ru/evrazes/` and `https://nsi.eaeunion.org/portal/1995`
- Patents: FIPS `https://www.fips.ru/`, Google Patents, Espacenet
- Record the URL and the result for each check. If a registry is unreachable, say so.

## Comparison

List each inconsistency with: where it appears, what the site or Pepita says, what the document says, and a suggested fix. Do not change the live site. Do not push.

## Pepita entries

One entry per document (or per distinct statement group), with:

- a document-specific citation ID
- attribution (issuer, number, date)
- exactly one evidence class
- a statement of what the document does and does not establish

Do not place regulatory or patent documents into the numbered study-citation system used for PubMed sources.
