# CiV TCPA Index

A demo website by Comply iV: every company sued in federal court under the TCPA, with its lawsuit
history, lawsuit risk level, remediation and reports. Plain HTML, CSS and JavaScript, no framework.
Not legal advice.

## Run
```
python3 -m http.server 8080 --directory site
```
Then open http://localhost:8080.

## Update the data
1. In Supabase, export `select * from cases_detail;` as CSV (set the result limit to "No limit").
2. Convert it and rebuild the site data:
```
node scripts/csv-to-source.mjs "path/to/export.csv"   # writes source-data/tcpa-data.js
node scripts/build-data.mjs                           # writes site/data/*.json
node scripts/build-data.mjs --check                   # checks counts and that no plaintiff names leak
```

## Test
`node tests/run-site.js`

## Layout
- `site/`: the website (deployed as-is; `site/data/` is generated)
- `scripts/`: data conversion and build
- `source-data/`: source case data (`tcpa-data.js`) and the original TCPA Index portal it came from
- `tests/`: test runner and tests for `site/js`
- `docs/specs/`: the site design
