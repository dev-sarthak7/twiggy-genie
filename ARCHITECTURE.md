# Architecture

Twiggy Genie is one Next.js app and one Postgres database. The app serves a REST API, an MCP server and the Genie chat. All three run the same service functions, so a rule is written once and holds everywhere.

```mermaid
flowchart TB
  browser["Genie web app<br/>chat, tool trace, live cart"]
  external["Any MCP client<br/>bearer token"]

  subgraph app["Next.js app"]
    chat["POST /api/chat<br/>Genie agent loop"]
    gate["Consent gate<br/>around place_order"]
    rest["REST API<br/>/api/*"]
    mcp["MCP server<br/>/mcp, 8 tools"]
    services["Services<br/>search, cart, checkout, orders"]
    domain["Domain rules<br/>diet, allergens, limits, order timeline"]
  end

  gemini["Gemini<br/>main and backup model"]
  db[("Postgres")]

  browser -->|"message text"| chat
  browser -->|"cart, orders, live status"| rest
  chat <-->|"prompt, tool calls"| gemini
  chat --> gate
  gate -->|"MCP client, in process"| mcp
  external -->|"Streamable HTTP"| mcp
  rest --> services
  mcp --> services
  services --> domain
  services --> db
```

## Where things live

| Path                      | Responsibility                                                                     |
| ------------------------- | ---------------------------------------------------------------------------------- |
| `src/server/domain`       | Pure rules with no database: diet conflicts, limits, delivery time, order timeline |
| `src/server/services`     | Every business operation. The only code that reads or writes orders and carts      |
| `src/server/contracts.ts` | Zod schemas for all input and output, shared by REST and MCP                       |
| `src/server/mcp`          | The MCP server: tool names, descriptions and error mapping                         |
| `src/server/genie`        | The agent: prompt, turn loop, consent gate, model fallback                         |
| `src/app`                 | Routes and pages. Thin: parse, call a service, respond                             |
| `src/components`          | The web interface. `genie-provider.tsx` holds the open chat and the cart           |
| `evals`                   | The eval runner, simulated user and grader                                         |

## Life of an order

```mermaid
sequenceDiagram
  actor U as User
  participant G as Genie
  participant C as Consent gate
  participant S as Server

  U->>G: order something spicy under 300
  G->>S: search_restaurants, add_to_cart
  G->>S: preview_order (max_total 300)
  S-->>G: bill and confirmation id, tied to this exact cart
  G-->>U: shows the bill and asks
  U->>G: yes
  Note over C: Before the model runs, code checks that the<br/>last message offered an id and this is a plain yes
  G->>C: place_order (id)
  C->>S: only if it is the approved id
  S->>S: lock, check owner, expiry, single use, same cart
  alt over ₹2,000 or over the default budget
    S-->>G: RECONFIRMATION_REQUIRED and a new id
    G-->>U: asks a second time
  else
    S-->>G: order placed
  end
```

## Data model

```mermaid
erDiagram
  users ||--|| profiles : has
  users ||--o{ auth_tokens : "signs in with"
  users ||--|| carts : owns
  users ||--o{ chats : keeps
  users ||--o{ confirmations : previews
  users ||--o{ orders : places
  restaurants ||--o{ dishes : serves
  carts ||--o{ cart_items : holds
  dishes ||--o{ cart_items : "added as"
  confirmations ||--o| orders : "unlocks one"
  orders ||--o{ order_items : contains

  profiles {
    text name "optional"
    enum diet
    enum[] allergens
    enum city
    int default_budget
  }
  auth_tokens {
    text token_hash PK
    enum kind "session or mcp"
    timestamp expires_at
  }
  chats {
    uuid id PK
    jsonb messages
    timestamp updated_at
  }
  confirmations {
    text id PK
    text cart_hash
    int total
    text[] step_up_reasons
    timestamp expires_at
    timestamp consumed_at
  }
  orders {
    text id PK
    text confirmation_id UK
    int total
    timestamp placed_at
    timestamp cancelled_at
  }
```

- Dish names and prices are copied into `order_items`, so a later menu edit does not rewrite an old bill.
- `orders.confirmation_id` is unique. Even if the application code were wrong, the database would refuse a second order for the same confirmation.
- Order status is not stored. See "Order simulator" below.

## Guardrails: which layer enforces what

The prompt decides how Genie talks. Code decides what can happen.

| Rule                                                          | Enforced in                                                                | Holds for external MCP clients |
| ------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------ |
| No dish with the user's allergen, none that breaks their diet | `findConflicts`, checked on add, preview and placement                     | Yes                            |
| No order without a preview                                    | A random confirmation id, single use, 10 minutes, one user, one exact cart | Yes                            |
| Ask again above ₹2,000 or the default budget                  | `placeOrder` refuses the first id and issues a second                      | Yes                            |
| Stay within a limit stated in chat                            | `max_total` on `preview_order`                                             | Yes, if the client passes it   |
| A person said yes to the bill they saw                        | Consent gate in `src/server/genie/consent.ts`                              | No, see below                  |
| Hidden instructions in restaurant data are ignored            | Free-text descriptions never leave the server                              | Yes                            |

The server can prove that a preview happened, but not that a person saw it. Genie owns the chat, so Genie checks that half: the message before the user's must have offered this id, and the user's reply must be a plain yes. "Yes, but add a naan" does not count. An external client has to do the same for its own users, and the tool descriptions say so.

## Decisions and trade-offs

**One app instead of three services.** Less to deploy and no network calls between parts. The cost is that they scale together. The folders above are the seams if they ever need to be split.

**Genie uses MCP even though it runs in the same process.** Genie has no private shortcut, and every chat exercises the MCP server. The client's `fetch` hands requests straight to the handler, so there is no extra network hop.

**Stateless MCP.** Each request builds a server for one user and discards it, so any serverless instance can answer. The cost is that the server cannot push messages, so clients poll `track_order`.

**The chat history lives on the server.** The browser sends only new text. A client therefore cannot invent a message that claims a bill was shown. Every chat is kept and can be reopened. The cart belongs to the user, not to a chat, so a yes in a reopened chat only works while its bill is under 10 minutes old and still matches the cart.

**Order simulator as a function of time.** All transition times follow from the moment an order is placed, so status is computed, not updated. There is no worker to run or to get stuck. A real system would receive events from restaurants and riders.

**One provider around every page.** The open chat and the cart live in the layout shared by the chat, orders, past chats and settings pages. A reply therefore keeps streaming while the user looks at another page. The order history is read on the server, and only an order on its way opens a live connection. "Order again" sends Genie a normal message, so an old order goes through the same diet, price and consent checks as a new one.

**Search filters in SQL, then in memory.** With 500 dishes per city this is fast and keeps one definition of a diet conflict. A much larger catalogue would need full-text search and diet columns in the index.

**A small, fast model with a backup.** Ordering needs correct tool calls more than long reasoning. If the main model refuses, the same request goes to the backup at once. If it is silent for 4 seconds, the backup is asked as well, and then once more, and the first to answer wins. This is because the same request to Gemini took 1 second one time and 18 another. The cost is that two models must be tested, and that a slow call can use up to three requests.

**Voice in the browser, not on the server.** The Web Speech API adds no cost, no delay and no audio handling to the backend, and speech becomes text before it reaches Genie, so every rule applies unchanged. The cost is that recognition quality depends on the browser, and some browsers have none. Browsers often write dish names as English words, such as "Italy" for idli, so `src/lib/dish-words.ts` corrects a fixed list of them before the text is sent. A list is predictable and testable, but it only knows the mistakes written in it. Genie's instructions cover the rest. Someone listening may not see the bill, so code adds the server's total to the spoken reply if the model left it out.

**Dark mode in the profile.** Everyone starts in light mode, and the login page is always light. The choice in Settings is saved with the account, so it follows the user to any device and does not carry over to the next person on a shared browser. The server already looks up the signed-in user for each page, so it knows the theme before it renders and the page never flashes white first. Each colour in `globals.css` has a light and a dark value side by side, so components do not know which mode is on.

**Embedded Postgres in development.** Without `DATABASE_URL` the app uses PGlite, so setup needs no database install. Both run the same migrations.

## Security and privacy

- Passwords are hashed with scrypt. Tokens are stored only as SHA-256 hashes.
- Session cookies are HttpOnly and SameSite=Lax. MCP tokens work only on `/mcp` and the API, not for chat or settings.
- No tool accepts a user id. The user always comes from the token.
- Voice recordings never reach Twiggy. Some browsers, including Chrome, send them to their own speech service.
- Chat messages, diet, allergens and past orders are sent to Google's Gemini API, and so is the delivery address when an order is previewed.
- The name is optional and only appears on the user's own pages. No tool returns it, so it is not sent to Gemini from the profile. Twiggy does not ask for a phone number, because deliveries are simulated and nothing would use one.
- `POST /api/eval/token` is public because the assignment requires it. It creates a new, empty user and cannot reach an existing one.

## Known limits

- Sign-up has no email verification, and there is no rate limiting. Both are needed before real use.
- If the model fails to pass a limit the user stated as `max_total`, the server cannot know about it. The default budget and the ₹2,000 rule still apply.
- Past chats cannot be deleted yet. The lists of chats and orders show the newest 50.
- Two messages sent at once from two tabs, in the same chat, can overwrite each other in its history. Orders are safe, because checkout is locked in the database.
- Allergen data comes from the dataset's tags. Genie cannot speak about traces or cross-contamination.
