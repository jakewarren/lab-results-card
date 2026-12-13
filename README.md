# Lab report to Apple Health card

A web page that reads a lab report PDF (Function Health, Quest, CPL, and other labs as best it can), shows every result in a table for you to check, and saves a SMART Health Card file that Apple Health can import. Results that a report shows only as a picture or chart can't be read; you can add them by hand on the page.

Not a medical device. Not from your lab. Check every value against your original report. Apple Health only lets you delete a whole import, not single results.

## Privacy

Everything happens in your browser. The page's Content-Security-Policy is `default-src 'self'`, so it can't send data to another site. Nothing is stored: no cookies, no analytics, no local storage. Reloading the page drops everything.

Where the page can't read a result, it offers to ask your own AI. Only if you choose that does anything of your report leave the device, and you do the copying yourself: the page shows a text that you copy into your AI, and you paste its answer back. For results the page couldn't read or recognize, the text holds only those lines. When the page couldn't read a single value, the text holds your whole report: your name, date of birth and everything else printed on it. You can delete what you don't want to share before you copy. For a scanned PDF, you attach the PDF itself. The company behind your AI sees whatever you copy or attach. The page itself still sends nothing.

## Cards show as unverified

The card is signed in your browser with a key made for that one card and thrown away afterwards. No lab or known issuer vouches for it, so Apple Health shows the records as unverified. Import still works; this was confirmed on an iPhone.

## Importing

Save the file, then open it from the Files app and choose Share › Health. Opening it straight from iCloud Drive doesn't work. The page itself needs Safari on iOS 16.4 or later, or a current desktop browser. The import into Apple Health happens on the iPhone.

## Running locally

```
python3 -m http.server -b 127.0.0.1 -d site 8137
```

Then open http://127.0.0.1:8137.

## Tests

```
npm test
```

Needs Node 22.13 or later; no `npm install`. Tests that need a real report read it from `samples/private/` and are skipped when it's missing. GitHub's run skips them, so run the tests on a computer that has real reports before you publish a change to the parser. The `samples/` folder is never committed.
