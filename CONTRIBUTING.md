# Contributing

Pull requests are welcome.

## Running it locally

```
python3 -m http.server -b 127.0.0.1 -d site 8137
```

Then open http://127.0.0.1:8137.

## Tests

```
npm test
```

Needs Node 22.13 or later. There's nothing to install.

Some tests read real lab reports from `samples/private/` and are skipped when that folder is missing, as it is on GitHub. The folder is git-ignored: never commit a real report.

## A good pull request

- `npm test` passes.
- A change to how reports are read comes with a test.
- No real lab data anywhere. Test fixtures use made-up names, dates and values.

## Where things are

- `site/`: the page, and everything that gets deployed.
- `site/lib/`: reading the PDF, finding the results, the checks, and building the card.
- `site/data/dictionary.json`: the tests the page knows, with their LOINC codes. A missing test gets added here.
- `tests/`: the tests, run with Node's built-in test runner.
