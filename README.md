# API Change Brief

**Plaid's API description changed 468 times in a year. One customer has 20 of those to check.**

**[Open the live demo](https://rbbtz.github.io/api-change-brief/)**

![A dark patch panel with 321 sockets and cables running to the seven endpoints this customer uses](docs/screenshot.png)

---

## The problem

When an API changes, someone has to work out which customers are affected. Release notes are written for everyone. Most lines do not matter to any single customer, and the one that does is easy to miss.

This tool starts from the endpoints one customer uses. It finds the changes that touch them, sorts those by how urgent they are and writes the note to send.

## Who it is for

**Primary user:** a technical account manager or solutions consultant who looks after customers built on an API.

**Job to be done:** when a new version comes out, tell me what this customer has to change, so I can reach them before their code fails.

## What it does

| Feature | Why it is there |
|---|---|
| Starts from a customer's endpoints | "What changed" is the wrong question. "What changed for them" is the right one. |
| Sorts changes into three levels | A new required field and a new status value need different conversations |
| Lists a shared change once | Plaid's account object appears on dozens of endpoints. Repeating it would bury the rest. |
| Lets you mark a change as not relevant | Only the account manager knows the customer never uses that option |
| Writes the note | The work is finished when the customer has been told |
| Reads a request log | Finds each customer's endpoints, so nobody has to choose them by hand |
| Ranks customers | Tells you who to call first |
| Writes every note at once | A release can touch dozens of customers |
| Compares your own files | Works with any OpenAPI 3 description, read in the browser |

The log can be a CSV, one JSON record per line, or a HAR file from a browser. Each row needs a customer and a path.

To stop a release that would break a customer:

```
node bin/api-change-brief.js old.yml new.yml usage.csv --notes notes --fail-on must
```

## How urgent is a change

| Level | Example | Why |
|---|---|---|
| Must act | A request has a new required field | Every correct request from last year is now incomplete |
| Act if used | An optional field was removed | It matters only to customers who send it or read it |
| New case | A status can return a value that did not exist before | Nothing was taken away, but strict code can fail on it |

**Direction matters.** Removing an allowed value from a request can break a customer. Removing one from a response cannot. A new value is the other way around.

**Nesting matters.** A new required field inside an optional object affects only the customers who send that object. My first version marked these as urgent for everyone, which would have sent needless warnings.

## Checking it against Plaid's own notes

Plaid marks breaking changes in its [changelog](https://github.com/plaid/plaid-openapi/blob/master/CHANGELOG.md). Between the two versions compared here, 87 entries carry that mark. I read them against my results:

| Entries | What they are |
|---|---|
| 37 | Apply to one client library, such as Go |
| 17 | Name only endpoints added during the year |
| 11 | Name no endpoint |
| 12 | Name an older endpoint but change only code types, or fields that also arrived during the year |
| **10** | **Would affect a customer who last looked in December 2025** |

The tool finds all 10. They are now tests. I sorted the entries by hand, so the grouping is my judgment.

## Why it looks this way

The page is a telephone patch panel. Each socket is an endpoint, grouped by the first part of its path. Cables run to the ones a customer uses, and the cable color says how urgent the changes are. It answers the account manager's real question at a glance: which of these lines is mine, and is it live?

The colors come from one set in _A Dictionary of Color Combinations_, which Sanzo Wada began in the 1930s. Every project of mine uses the same set.

## Limits

- **It compares descriptions, not behavior.** Some edits correct the documentation to match what the API already did. A result is a reason to check.
- **Changes in behavior are invisible** when no field changes, such as a new default.
- It covers JSON requests and successful responses. It does not cover webhooks or error formats.
- The customers are invented. The API changes are real.

## How I would measure it

These are proposed measures. The project has not been tested with users yet.

- **Outcome:** customer integrations that fail after a release because of a change they were not told about
- **Leading signal:** days between a release and the note reaching the customer
- **Guardrail:** share of listed changes marked "does not apply", since a noisy list stops being read

## What I would do next

1. Watch three account managers handle a real release and see what they cut from the note.
2. Add webhooks, where a new event type can surprise a customer in the same way.

## Run it

Download the folder and open `index.html`. There is nothing to install. Run the tests with Node 20 or later:

```
npm test
```

Refresh the Plaid data:

```
node scripts/get_plaid.js
```

```
src/diff.js            comparison, levels, grouping and wording
src/note.js            the customer note
src/usage.js           reads request logs and ranks customers
src/app.js             interface
bin/                   the command line version
data/plaid.js          changes between five earlier versions and the latest
scripts/get_plaid.js   downloads the versions and builds that file
test/                  26 tests, 10 of them from Plaid's own notes
vendor/                js-yaml 4.1.0, MIT License
```

## About

I'm [Rob Betz](https://github.com/rbbtz), a product manager in Brooklyn. This is an independent project and is not connected to Plaid.

MIT License.
