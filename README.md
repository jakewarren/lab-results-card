# Lab results for Apple Health

Turn the PDF of your lab report into records you can add to the Health app on your iPhone.

**[Open the page](https://jakewarren.github.io/lab-results-card/)**

It works best with reports from Function Health, Quest and CPL, and reads other labs as best it can.

Check every value against your original report before you add it. Apple Health can only delete a whole import, not single results.

## How to use it

1. Open the page in Safari on your iPhone (iOS 16.4 or later), or in a current browser on a computer.
2. Choose the PDF of your lab report.
3. Check the results. The page marks anything it isn't sure about. Fix what's wrong and add any result it missed. If it couldn't read some results, it can help you ask your own AI to read them.
4. Create the card and save the file. If you made it on a computer, move the file to your iPhone.
5. On your iPhone, open the file from the Files app and choose Share › Health. Opening it straight from iCloud Drive doesn't work.

Your results then show in the Health app under Browse › Lab Results.

## How it works

**Reading your report.** The page reads the text of your PDF, finds each test with its result, unit and range, and shows them in a table for you to check. It can't read a scanned report, or results that the PDF shows only as a picture or a chart. You can add those by hand, or ask your own AI to read them.

**Standard test codes.** Labs name the same test in different ways, such as "GLUCOSE" or "Glucose, Serum". The page gives each test its LOINC code, the standard code for that lab test. That's how Health knows two results are the same test and puts them on one chart, even when they come from different reports.

**SMART Health Card.** The page puts your results into a SMART Health Card: a standard file for carrying a signed copy of health records, such as test results or vaccinations. Apple Health imports these files. The card also holds your name and date of birth, which you check on the page.

**Why Health says "unverified".** A card from a lab or doctor is signed by them, and Health shows a check mark when it trusts who signed it. Your card is signed by the page, not by your lab, so Health shows the records as unverified. That's expected, and the import still works.

## Privacy

- Your report stays on your device. The page reads it in your browser, sends nothing anywhere and stores nothing. Reloading the page clears everything.
- The one exception is "Ask your own AI", and only if you choose it. You copy a text from the page into your AI and paste its answer back, so the company behind that AI sees what you copy. It can include your name and date of birth: delete anything you don't want to share before you copy it.

## More

- [CONTRIBUTING.md](CONTRIBUTING.md): run the page yourself, run the tests, or send a change.
- [NOTICE.md](NOTICE.md): LOINC and pdf.js.
