# Contributing to Mapshaper

Bug reports are the most useful contribution. Please include the command you ran, what you expected, what happened, and a small data file that shows the problem.

## Pull requests

Every pull request takes time to review, including small ones.

- **Open an issue first**, unless you are fixing a bug that you ran into while using Mapshaper. This applies to new features, changes to output or default behavior, and refactoring.
- **Describe the real task and data that the problem affected.** "This function is inconsistent with that one" is usually not enough reason to make a change, especially if it would alter the output of existing scripts.
- **Combine related fixes.** Look for the same problem in similar code, such as other file formats, instead of sending several small pull requests.
- **Add a test** that fails without your change.

Pull requests for problems that were found only by scanning the code may be closed without a detailed review.

## AI tools

You can use AI tools, but please say so in the pull request. Reproduce the problem yourself, make sure you understand the change, and be ready to answer questions about it.

## Running the tests

```bash
npm install
npm run build   # run this after editing anything in src/
npm test
npm run lint
```
