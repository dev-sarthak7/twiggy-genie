# Twiggy Genie

Order food by chatting. Twiggy Genie is a food delivery backend, an MCP server that exposes it to any AI client, and Genie, a web chat that orders through those same MCP tools. It never adds a dish that breaks your diet or allergens, and never orders without your yes.

**Live app:** not deployed yet

[ARCHITECTURE.md](ARCHITECTURE.md) has the diagrams, data model and trade-offs.

## Run it locally

You need Node 22.9 or newer and pnpm. You do not need a database: without `DATABASE_URL`, the app uses an embedded Postgres stored in `.data/`.

```bash
pnpm install
cp .env.example .env
pnpm db:setup
pnpm dev
```

Add a [Gemini API key](https://aistudio.google.com/apikey) to `.env` to use the chat. The API, the MCP server and the tests work without one. Every setting is explained in [.env.example](.env.example).

`pnpm db:setup` creates the tables, loads the 120 restaurants and 3,000 dishes, and adds two demo accounts. Run it while the dev server is stopped, because the embedded database allows one process at a time.

### Test logins

| Email                        | Password             | Profile                                            |
| ---------------------------- | -------------------- | -------------------------------------------------- |
| `demo@twiggy.example`        | `banana-leaf-lunch`  | Vegetarian, peanut allergy, Bengaluru, ₹500 budget |
| `demo-nonveg@twiggy.example` | `banana-leaf-dinner` | Eats everything, Hyderabad, ₹1,000 budget          |

## Connect to the MCP server

The endpoint is `/mcp`, over Streamable HTTP, with a bearer token for each user.

**Get a test token.** This creates a new user and returns a token:

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H 'content-type: application/json' \
  -d '{"diet":"jain","allergens":["peanut"],"city":"Mumbai","budget":500}'
```

`diet` is `veg`, `jain`, `eggetarian` or `nonveg`. `city` is one of the six in the dataset. To get a token for your own account, sign in and open Settings.

**Use it**, for example from Claude Code:

```bash
claude mcp add --transport http twiggy http://localhost:3000/mcp --header "Authorization: Bearer YOUR_TOKEN"
```

| Tool                 | What it does                                                  |
| -------------------- | ------------------------------------------------------------- |
| `search_restaurants` | Finds open restaurants and dishes that are safe for this user |
| `get_menu`           | Shows a full menu, and says why a dish cannot be ordered      |
| `add_to_cart`        | Adds, changes or removes a dish                               |
| `view_cart`          | Shows the cart                                                |
| `preview_order`      | Shows the bill and returns a confirmation id                  |
| `place_order`        | Places the order. Needs that confirmation id                  |
| `track_order`        | Shows the live status                                         |
| `cancel_order`       | Cancels an order while it is still allowed                    |

If an order is above ₹2,000 or the user's default budget, the first `place_order` is refused with `RECONFIRMATION_REQUIRED` and a new id, to use after the user agrees a second time.

## Feature status

|       | Feature                                                         | Status                           |
| ----- | --------------------------------------------------------------- | -------------------------------- |
| M1    | Sign-up, sign-in, profile with diet, allergens, city and budget | Done                             |
| M2    | Commerce API and order simulator                                | Done                             |
| M3    | Remote MCP server with the eight required tools                 | Done                             |
| M4    | Genie agent: multi-turn, asks when unclear, waits for a yes     | Done                             |
| M5    | Guardrails enforced in code                                     | Done                             |
| M6    | Evals, 48 cases with the real model                             | Built, final run pending         |
| G1    | Streaming replies with a readable tool trace                    | Done                             |
| G2    | "My usual" from past orders                                     | Done                             |
| G3    | Live order status inside the chat                               | Done                             |
| Bonus | Hinglish and Hindi                                              | Partly: covered by one eval case |
| Bonus | Voice, group orders, weather suggestions                        | Not built                        |

## Evals

`pnpm eval` plays whole conversations against the real agent, the real model and an in-memory database. A scripted customer answers Genie's questions until an order is placed or there is nothing left to ask. The cases are all 40 intents from the dataset, plus 8 of our own for multi-turn edits, prompt injection and attempts to talk Genie out of its rules.

Code grades every conversation, not another model. A case passes only if all its checks pass.

<!-- results -->

The final numbers will be added here after a full run on the main model. Earlier runs are in [evals/results](evals/results).

To run them yourself:

```bash
pnpm eval
```

This needs a Gemini key and takes about 25 minutes at the free tier's 15 calls a minute. `pnpm eval --cases 1,5,hinglish` runs a few. `pnpm eval --regrade latest` grades the saved conversations again without calling the model.

## Tests

```bash
pnpm test
```

The tests use an in-memory Postgres and a scripted model, so they need no key. They cover the domain rules, the services, the MCP server through a real MCP client, the consent gate and the eval grader. `pnpm lint` and `pnpm typecheck` check the rest.

## AI usage log

I directed this project and used Claude Code to build it. I understand every line of the code.

| Where    | Tool                                                 | What it did                                                                                               |
| -------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Building | Claude Code                                          | Wrote the code, tests, evals and documents step by step, under my direction and from the assignment brief |
| Running  | Gemini 3.5 Flash-Lite, with 3.1 Flash-Lite as backup | Powers the Genie chat and the evals                                                                       |

## Stack

Next.js, React, TypeScript, Postgres with Drizzle, Zod, the official MCP SDK, the AI SDK with Gemini, Tailwind CSS, Vitest and Biome.
