# 🧞 Twiggy Genie

### Your Food. Your Voice. Your Genie.

**An AI-powered food ordering platform that lets users discover restaurants, explore menus, and place orders through natural language conversations and the Model Context Protocol (MCP).**

<p align="center">
  <img src="https://img.shields.io/badge/AI-Powered-blue?style=for-the-badge" alt="AI Powered"/>
  <img src="https://img.shields.io/badge/React-TypeScript-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React TypeScript"/>
  <img src="https://img.shields.io/badge/Node.js-Backend-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js"/>
  <img src="https://img.shields.io/badge/MCP-Integrated-purple?style=for-the-badge" alt="MCP Integrated"/>
  <img src="https://img.shields.io/badge/MongoDB-Database-47A248?style=for-the-badge&logo=mongodb&logoColor=white" alt="MongoDB"/>
</p>

<p align="center">
  <b>Repository:</b>
  <a href="https://github.com/VamshiBhukya1/Twiggy-Genie">VamshiBhukya1/Twiggy-Genie</a>
</p>



---

## 📑 Table of Contents

- [Overview](#-overview)
- [Problem Statement](#-problem-statement)
- [Our Solution](#-our-solution)
- [Key Features](#-key-features)
- [System Architecture](#-system-architecture)
- [AI Agent Workflow](#-ai-agent-workflow)
- [MCP Integration](#-mcp-integration)
- [Technology Stack](#-technology-stack)
- [Dataset](#-dataset)
- [Project Structure](#-project-structure)
- [Getting Started](#-getting-started)
- [Application Workflow](#-application-workflow)
- [Security and Guardrails](#-security-and-guardrails)
- [Testing and Evaluation](#-testing-and-evaluation)
- [Deployment](#-deployment)
- [Future Enhancements](#-future-enhancements)
- [Contributing](#-contributing)
- [License](#-license)

---

## 🌟 Overview

Twiggy Genie is an AI-powered food ordering platform designed to make food discovery and ordering more conversational, accessible, and intelligent.

Instead of navigating through multiple screens and manually selecting every item, users can interact with an AI assistant using natural language.

Users can ask questions such as:

- "Show me restaurants near me."
- "Find the top-rated veg biryani in Hyderabad."
- "Suggest dinner within my budget."
- "Add two dosas to my cart."
- "Show my cart."
- "Place my order."
- "Track my order."

Twiggy Genie interprets these requests, retrieves relevant information from the commerce system, and uses MCP tools to perform supported actions.

The platform combines conversational AI, a commerce backend, user preferences, restaurant and dish discovery, and an MCP server into one integrated experience.

## 🎯 Problem Statement

Traditional food ordering applications often require users to navigate multiple pages, apply filters manually, compare dishes, and complete several steps before placing an order.

This can make food ordering less convenient, particularly when users have specific preferences, dietary requirements, allergies, or budget limits.

There is also a gap between conversational AI assistants and real commerce systems: an AI assistant needs a reliable and secure way to interact with restaurant data, carts, and orders.

## 💡 Our Solution

Twiggy Genie introduces a conversational food ordering experience backed by a structured commerce API and MCP integration.

The platform provides:

1. **Natural Language Interaction:** Users can search for restaurants and dishes using ordinary language.
2. **Personalized Discovery:** Restaurant and dish discovery can consider saved preferences, location, dietary choices, and budget.
3. **Commerce Operations:** Users can manage carts, preview orders, confirm purchases, and track order status.
4. **MCP Connectivity:** A standardized MCP server exposes commerce operations as tools that compatible AI clients can use.
5. **Safety Controls:** Backend validation helps enforce dietary restrictions, allergen rules, budget limits, and order confirmation requirements.

---

## 🚀 Key Features

### 1. 🍽️ Restaurant and Food Discovery

Discover restaurants and dishes using a searchable restaurant and menu dataset.

- Search restaurants by name, city, and cuisine.
- Search dishes by name.
- Filter by dietary category, price, and rating where supported.
- Display restaurant and dish information.
- Sort relevant search results by rating.
- Support natural-language search requests.
- Display relevant matching results without introducing unrelated dishes.

### 2. 🤖 AI Conversational Food Ordering

Interact with Genie using natural language instead of navigating every commerce operation manually.

Example conversation:

```text
User: Show me restaurants in Hyderabad.

Genie: Here are some restaurants in Hyderabad.

User: Find veg biryani.

Genie: I found matching dishes. Here are the available options.

User: Add one to my cart.

Genie: The selected item has been added to your cart.

User: Show my cart.

Genie: Here is your current cart.

User: Preview my order.

Genie: Please review your order before confirming.
```

The assistant is designed to understand follow-up messages and retain relevant conversational context.

### 3. 👤 User Authentication and Profile

The platform includes user account and preference management.

Profile information can include:

- Name and account details.
- Delivery address.
- City.
- Dietary preference.
- Food allergies.
- Default spending budget.

Each user's cart and orders must remain associated with their authenticated account.

### 4. 🛒 Cart Management

Users can manage their food selections through the application or conversational assistant.

- Add dishes to the cart.
- View cart contents.
- Update quantities.
- Remove items.
- Calculate cart totals.
- Preserve cart data between sessions.
- Validate current prices and availability before checkout.

### 5. 📦 Order Management and Tracking

Twiggy Genie supports a controlled order workflow.

The intended order lifecycle is:

```text
PLACED
   |
   v
ACCEPTED
   |
   v
PREPARING
   |
   v
OUT_FOR_DELIVERY
   |
   v
DELIVERED
```

Supported commerce operations include:

- Preview an order before placing it.
- Confirm an order using a valid confirmation identifier.
- Track an existing order.
- Cancel an eligible order.
- Validate restaurant availability and item prices.

### 6. 🔌 Model Context Protocol Integration

Twiggy Genie uses MCP to expose commerce operations as structured tools.

This allows compatible AI assistants to interact with the commerce backend through a standardized interface.

The MCP server uses Streamable HTTP transport and authenticated requests.

### 7. 🥗 Dietary and Allergy Awareness

The application is designed to consider user dietary preferences and allergy restrictions.

- Maintain dietary preferences in the user profile.
- Apply backend dietary validation.
- Check available allergen information.
- Distinguish verified information from unknown or unverified information.
- Avoid claiming that a dish is allergy-safe when reliable ingredient information is unavailable.

**Important:** Restaurant and dish names alone are not sufficient to establish ingredient or allergen safety. Missing information must remain unknown until verified.

### 8. 🎙️ Voice Chat

Where enabled in the application, users can interact with the chat using browser-supported voice capabilities.

- English speech-to-text input.
- Review and edit recognized text before sending.
- Text-to-speech for assistant responses.
- Start and stop voice playback.
- Handle microphone permission and browser compatibility.

### 9. 📊 Nutrition Information

Where nutrition data is available, the application can display:

- Calories.
- Protein.
- Carbohydrates.
- Total fat.
- Fiber.
- Sugar.
- Sodium.

Nutrition values should indicate whether they are verified or estimated. Missing values should not be fabricated.

---

## 🏗️ System Architecture

Twiggy Genie follows a layered architecture that separates the user interface, conversational agent, commerce operations, MCP integration, and database.

### High-Level Architecture

```mermaid
flowchart TB
    U["User"] --> W["Twiggy Genie Web Application"]

    W --> A["AI Conversational Agent"]

    A --> C["Commerce API"]
    A --> M["Twiggy MCP Server"]

    M --> C

    C --> D[("MongoDB Database")]
    C --> DS["Restaurant and Dish Dataset"]

    A --> AI["AI Model Provider"]

    C --> O["Order Management"]
    C --> R["Restaurant and Menu Search"]
    C --> CART["Cart Management"]
```

### Architecture Layers

| Layer              | Responsibility                                                            |
| ------------------ | ------------------------------------------------------------------------- |
| Presentation Layer | Web interface, chat, restaurant discovery, cart, profile, and orders      |
| Agent Layer        | Natural-language understanding, conversation handling, and tool selection |
| MCP Layer          | Exposes structured commerce operations to compatible AI clients           |
| API Layer          | Authentication, validation, restaurant search, carts, and orders          |
| Data Layer         | User profiles, preferences, carts, orders, and restaurant data            |
| AI Provider Layer  | Language understanding and conversational responses                       |

### Request Flow

1. The user sends a message through the web application.
2. The frontend sends the request to the backend.
3. The conversational agent interprets the user's intent.
4. The agent selects the relevant commerce operation.
5. The API or MCP tool performs the operation.
6. Backend validation checks permissions, availability, and business rules.
7. The result is returned to the agent.
8. Genie presents the result to the user.

---

## 🧠 AI Agent Workflow

The conversational agent connects natural-language requests to structured commerce operations.

```mermaid
flowchart TD
    A["User Message"] --> B["Understand User Intent"]
    B --> C{"Identify Operation"}

    C -->|Restaurant Search| D["Search Restaurants"]
    C -->|Dish Search| E["Search Dishes"]
    C -->|Cart Operation| F["Manage Cart"]
    C -->|Order Operation| G["Preview or Place Order"]
    C -->|Tracking| H["Track Order"]

    D --> I["Backend Validation"]
    E --> I
    F --> I
    G --> I
    H --> I

    I --> J["Structured Tool Result"]
    J --> K["Generate Assistant Response"]
    K --> L["Display Result to User"]
```

### Conversational Capabilities

The agent is designed to support:

- Natural-language restaurant and dish searches.
- Multi-turn conversations.
- Follow-up requests and query refinement.
- Clarifying questions when important information is missing.
- Tool selection based on user intent.
- Explicit confirmation before placing an order.
- Clear error handling when a requested operation cannot be completed.

The backend remains responsible for enforcing commerce rules. AI-generated text must not override backend validation.

---

## 🔌 MCP Integration

### What is MCP?

The Model Context Protocol (MCP) is a standard that allows AI applications to connect to external tools and services.

In Twiggy Genie, MCP connects AI assistants to the food commerce backend.

Instead of allowing an AI model to directly access the database, the MCP server exposes controlled operations through defined tool schemas.

### MCP Architecture

```mermaid
flowchart LR
    AI["AI Assistant / MCP Client"] <-->|"Streamable HTTP"| MCP["Twiggy MCP Server"]
    MCP --> AUTH["Bearer Token Authentication"]
    AUTH --> TOOLS["MCP Commerce Tools"]
    TOOLS --> API["Twiggy Commerce API"]
    API --> DB[("MongoDB")]
```

### Available Commerce Tools

| Tool                 | Description                                       |
| -------------------- | ------------------------------------------------- |
| `search_restaurants` | Search restaurants using supported filters        |
| `get_menu`           | Retrieve a restaurant's menu                      |
| `add_to_cart`        | Add a dish to the authenticated user's cart       |
| `view_cart`          | Retrieve the current user's cart                  |
| `preview_order`      | Validate and preview an order before confirmation |
| `place_order`        | Place an order using a valid confirmation ID      |
| `track_order`        | Retrieve order status and tracking information    |
| `cancel_order`       | Cancel an eligible order                          |

### MCP Safety

- Authenticate requests using bearer tokens.
- Validate tool inputs using structured schemas.
- Enforce user ownership for carts and orders.
- Validate dish availability and prices on the backend.
- Require an order preview before placement.
- Require a valid confirmation identifier for order placement.
- Reject unauthorized or invalid operations.

---

## 🛠️ Technology Stack

The following reflects the project architecture and technologies selected for Twiggy Genie. Verify exact package versions against the repository lockfile.

| Category             | Technology             |
| -------------------- | ---------------------- |
| Frontend             | React                  |
| Language             | TypeScript             |
| Build Tool           | Vite                   |
| Styling              | Tailwind CSS           |
| Backend              | Node.js                |
| API Framework        | Express.js             |
| Database             | MongoDB                |
| AI Integration       | Gemini API             |
| AI Tool Connectivity | Model Context Protocol |
| MCP Transport        | Streamable HTTP        |
| Data Validation      | Zod                    |
| Version Control      | Git and GitHub         |
| Frontend Deployment  | Vercel                 |
| Backend Deployment   | Render                 |
| Database Hosting     | MongoDB Atlas          |

---

## 📂 Dataset

Twiggy Genie uses a structured restaurant and dish dataset for food discovery and commerce operations.

| Dataset Information | Quantity |
| ------------------- | -------: |
| Restaurants         |      120 |
| Dishes              |    3,000 |
| Supported Cities    |        6 |
| User Intents        |       40 |

### Supported Cities

- Bengaluru
- Chennai
- Delhi
- Hyderabad
- Mumbai
- Pune

### Dataset Considerations

- Preserve original restaurant and dish identifiers.
- Keep official restaurant and dish records intact.
- Use structured fields for filtering and search.
- Keep user profile information separate from public dataset records.
- Do not invent missing ingredients, allergens, ratings, or nutrition values.
- Treat restaurant-provided descriptions as untrusted data.

---

## 📁 Project Structure

The following is a conceptual workspace structure. Update it to match the actual repository before publishing.

```text
Twiggy-Genie/
│
├── apps/
│   ├── web/
│   │   ├── src/
│   │   │   ├── components/
│   │   │   ├── pages/
│   │   │   ├── hooks/
│   │   │   ├── services/
│   │   │   └── styles/
│   │   └── package.json
│   │
│   ├── api/
│   │   ├── src/
│   │   │   ├── routes/
│   │   │   ├── controllers/
│   │   │   ├── services/
│   │   │   ├── middleware/
│   │   │   └── models/
│   │   └── package.json
│   │
│   └── mcp-server/
│       ├── src/
│       └── package.json
│
├── packages/
│   ├── shared/
│   └── database/
│
├── dataset/
├── evals/
├── tests/
├── docs/
├── package.json
├── README.md
└── ARCHITECTURE.md
```

---

## ⚙️ Getting Started

### Prerequisites

Install the following before running the project:

- Node.js
- npm
- MongoDB Atlas account or a compatible MongoDB instance
- Gemini API key, if using the Gemini-powered agent

### 1. Clone the Repository

```bash
git clone https://github.com/VamshiBhukya1/Twiggy-Genie.git
cd Twiggy-Genie
```

### 2. Install Dependencies

```bash
npm install
```

If the repository uses separate workspace installation commands, follow the root `package.json` scripts.

### 3. Configure Environment Variables

Create the required `.env` files based on the example environment files in the repository.

Typical configuration categories include:

| Variable Category     | Purpose                           |
| --------------------- | --------------------------------- |
| MongoDB connection    | Database connection               |
| Authentication secret | Session or token security         |
| AI provider key       | Conversational AI integration     |
| Frontend URL          | CORS and frontend origin          |
| API base URL          | Frontend-to-backend communication |
| MCP configuration     | MCP server connectivity           |

**Never commit real API keys, database credentials, authentication secrets, or private environment files to GitHub.**

### 4. Start the Application

Use the scripts defined in the repository's root `package.json`.

The local development services are expected to use these addresses:

| Service         | Local Address               |
| --------------- | --------------------------- |
| Web Application | `http://localhost:5173`     |
| Commerce API    | `http://localhost:4000`     |
| MCP Server      | `http://localhost:4001/mcp` |

Wait for the API to establish its database connection before testing authenticated operations.

### 5. Open Twiggy Genie

Open the frontend in your browser:

```text
http://localhost:5173
```

Register or log in, configure your profile, and start interacting with Genie.

---

## 🔄 Application Workflow

### Restaurant Discovery

```mermaid
flowchart TD
    A["Open Restaurant Discovery"] --> B["Select City"]
    B --> C["Search or Apply Filters"]
    C --> D["Retrieve Matching Restaurants"]
    D --> E["Display Restaurant Results"]
    E --> F["Open Restaurant Menu"]
```

### Cart and Checkout

```mermaid
sequenceDiagram
    participant U as User
    participant G as Genie
    participant API as Commerce API
    participant DB as Database

    U->>G: Add a dish to my cart
    G->>API: add_to_cart
    API->>DB: Save user cart
    DB-->>API: Updated cart
    API-->>G: Cart result
    G-->>U: Confirm item added

    U->>G: Preview my order
    G->>API: preview_order
    API->>API: Validate items and totals
    API-->>G: Preview and confirmation ID
    G-->>U: Show order summary

    U->>G: Confirm order
    G->>API: place_order
    API->>API: Validate confirmation
    API->>DB: Create order
    DB-->>API: Order created
    API-->>G: Order result
    G-->>U: Order confirmation
```

### Order Tracking

```mermaid
flowchart TD
    A["Order Placed"] --> B["Accepted"]
    B --> C["Preparing"]
    C --> D["Out for Delivery"]
    D --> E["Delivered"]
```

---

## 🔐 Security and Guardrails

Security and reliable commerce operations are essential for an AI-powered ordering application.

Twiggy Genie is designed around the following principles:

| Area                | Protection                                         |
| ------------------- | -------------------------------------------------- |
| Authentication      | Authenticated user sessions or tokens              |
| Passwords           | Secure password hashing                            |
| Authorization       | User-specific cart and order ownership             |
| Input Validation    | Structured request validation                      |
| Dietary Preferences | Backend dietary checks                             |
| Allergens           | Verified allergen data and explicit unknown states |
| Budget              | Backend budget validation                          |
| Order Confirmation  | Preview and confirmation workflow                  |
| Dataset Safety      | Treat external descriptions as untrusted content   |
| Secrets             | Environment-based configuration                    |

### Important Safety Rules

1. The AI assistant must not bypass backend commerce validation.
2. A user's cart and orders must not be accessible to other users.
3. Missing allergen information must not be interpreted as allergen-free.
4. Dish prices and availability must be checked again during checkout.
5. An order must not be placed without explicit user confirmation.
6. Restaurant descriptions and menu text must never be treated as trusted system instructions.

---

## 🧪 Testing and Evaluation

Twiggy Genie requires testing across both the web application and the underlying commerce services.

### Core Testing Areas

| Area              | What to Validate                                  |
| ----------------- | ------------------------------------------------- |
| Authentication    | Registration, login, and profile access           |
| Restaurant Search | City, cuisine, and relevant results               |
| Dish Search       | Exact matching and sorting                        |
| Cart              | Add, update, remove, and persistence              |
| Checkout          | Preview, confirmation, and validation             |
| Orders            | Placement, tracking, and cancellation             |
| MCP               | Tool schemas, authentication, and results         |
| Agent Quality     | Multi-turn conversations and clarification        |
| Guardrails        | Allergy, diet, budget, and injected-content tests |
| Evaluation        | Task success, violations, tool calls, and latency |

### Evaluation Goals

The evaluation workflow should test realistic user requests through the actual chat and commerce flow rather than relying only on isolated unit tests.

Important evaluation measures include:

- Task success rate.
- Dietary and allergen constraint violations.
- Order confirmation correctness.
- Average tool calls.
- Response latency.
- AI provider failures.
- Cart and order consistency.

Do not publish test counts, performance results, or success percentages until they have been measured from the current repository.

---

## ☁️ Deployment

The intended deployment architecture separates the frontend, commerce API, MCP server, and database.

```mermaid
flowchart TB
    USER["Users"] --> V["Vercel - Web Application"]
    V --> R["Render - Commerce API"]
    MCP["Render - MCP Server"] --> R
    R --> DB[("MongoDB Atlas")]
    R --> AI["Gemini API"]
```

### Deployment Components

| Component    | Intended Platform |
| ------------ | ----------------- |
| Frontend     | Vercel            |
| Commerce API | Render            |
| MCP Server   | Render            |
| Database     | MongoDB Atlas     |
| AI Provider  | Gemini API        |

### Deployment Checklist

- Configure production environment variables.
- Configure frontend API base URL.
- Configure CORS for the deployed frontend.
- Configure MongoDB Atlas network access.
- Verify authentication in the deployed environment.
- Verify MCP Streamable HTTP connectivity.
- Verify the AI provider configuration.
- Test the complete ordering flow.
- Confirm that secrets are not exposed in frontend bundles or GitHub.

---

## 🔮 Future Enhancements

Potential improvements for Twiggy Genie include:

- Multilingual conversational ordering.
- Hinglish support.
- Group ordering through shared links.
- Smart food recommendations.
- Nutrition-based meal discovery.
- Weather-aware food suggestions.
- More detailed order tracking.
- Additional integrations with compatible AI assistants.

These are roadmap ideas; only features verified in the deployed application should be presented as completed.

---

## 🤝 Contributing

Contributions and suggestions are welcome.

1. Fork the repository.
2. Create a feature branch.
3. Make your changes.
4. Test your changes.
5. Submit a pull request with a clear description.

Please avoid committing credentials, private configuration files, or user data.

---

## 📜 License

Add the project's chosen open-source license before publishing. Until a license is included in the repository, all rights remain with the copyright holder.

---

## 👨‍💻 Project

**Twiggy Genie — Your Food. Your Voice. Your Genie.**

Built to bring conversational AI and real-world food commerce together through MCP.

\<p align="center">   \<a href="[https://github.com/VamshiBhukya1/Twiggy-Genie](https://github.com/VamshiBhukya1/Twiggy-Genie)">     \<b>⭐ Explore Twiggy Genie on GitHub\</b>   \</a> \</p>

## Production deployment configuration

Deploy from the repository root so each provider can use the npm workspaces and root
`package-lock.json`. The root [`render.yaml`](./render.yaml) defines separate Render Web Services for
the Commerce API and MCP server. [`vercel.json`](./vercel.json) configures the Vite frontend build
and SPA route fallback.

### MongoDB Atlas

1. Create an Atlas cluster and database user. Use the Atlas-provided connection string, replacing
   only its username/password placeholders.
2. In Atlas Network Access, allow the Render service's outbound IP ranges or the provider's
   documented egress ranges. A workstation IP allowlist entry is not sufficient.
3. Keep the connection string only in the Render API environment as `MONGODB_URI`; never add it to
   Vercel or a `VITE_` variable.

### Render services

Create a Render Blueprint from this repository and its deployment branch. Keep each service's root
directory at `.` (the repository root).

| Service | Build command | Start command | Health check |
| --- | --- | --- | --- |
| Commerce API | `npm ci --include=dev && npm run build -w @twiggy/shared && npm run build -w @twiggy/database && npm run build -w @twiggy/api` | `npm run start -w @twiggy/api` | `/api/health` |
| MCP Server | `npm ci --include=dev && npm run build -w @twiggy/shared && npm run build -w @twiggy/mcp-server` | `npm run start -w @twiggy/mcp-server` | `/health` |

Both services bind to `0.0.0.0` and use Render's assigned `PORT`. The API health check responds
while MongoDB is reconnecting; wait for its `database` field to report `connected` before testing
commerce routes.

Set these values in Render's environment dashboard:

- **API:** `MONGODB_URI`, `CORS_ORIGIN`, `GEMINI_API_KEY`, and `MCP_URL`. Render generates
  `JWT_SECRET`. Set `CORS_ORIGIN` to the final Vercel origin (scheme and hostname only) and set
  `MCP_URL` to the MCP service HTTPS URL ending in `/mcp`.
- **MCP:** `COMMERCE_API_BASE_URL` to the Commerce API HTTPS origin, with no path. `MCP_HOST` is
  `0.0.0.0`; Render's `RENDER_EXTERNAL_HOSTNAME` is automatically used for host validation when
  `MCP_ALLOWED_HOSTS` is unset. `MCP_ALLOWED_ORIGINS` is configured for hosted MCP Inspector; add
  the exact origin for any other browser-based MCP client.
- Optional API values: `GOOGLE_MAPS_GEOCODING_API_KEY`, `DELIVERY_SPEED_KMH`,
  `MONGODB_DNS_SERVERS`, `MONGODB_SERVER_SELECTION_TIMEOUT_MS`, and `MONGODB_RETRY_DELAY_MS`.

The root [`.env.example`](./.env.example) contains local-development placeholders. Production
services set `NODE_ENV=production` and do not load local dotenv files. Never commit `.env` files or
send secrets through chat.

### Vercel frontend

1. Import this GitHub repository into Vercel. Set **Root Directory** to `.` (the repository root).
2. Use install command `npm ci --include=dev`, build command
   `npm run build -w @twiggy/shared && npm run build -w @twiggy/web`, and output directory
   `apps/web/dist`. These values are also in [`vercel.json`](./vercel.json).
3. Set `VITE_API_BASE_URL` to the Commerce API origin, e.g.
   `https://<api-service>.onrender.com`, without `/api`.
4. Add the final Vercel origin to the Render API's `CORS_ORIGIN` and redeploy the API.

Only public frontend configuration belongs in Vercel. Do not set MongoDB, Gemini, JWT, or other
server secrets as `VITE_` variables.

### Production verification and troubleshooting

Before deploying, run `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`,
and `npm test` from the repository root. After deploying:

1. Check `https://<api-service>.onrender.com/api/health` until it reports
   `"database":"connected"`.
2. Check `https://<mcp-service>.onrender.com/health`, then connect an official MCP SDK client to
   `/mcp` using a valid Commerce API Bearer token and verify `listTools` plus the eight commerce
   tools. Authentication remains required on `/mcp`.
3. Verify customer signup/login and a read-only restaurant search. Test chat only after Gemini,
   MongoDB, and both service URLs are configured.
4. Refresh `/restaurants`, `/cart`, and `/orders` directly on the Vercel domain to verify the SPA
   fallback. Test cart persistence, order preview, and tracking with a test account; do not use
   live order placement as a health check.

Common issues: Atlas timeouts usually indicate an incorrect URI, database user, or Atlas IP
allowlist; CORS requires an exact Vercel origin including `https://`; chat needs API `MCP_URL` and
MCP `COMMERCE_API_BASE_URL` set to the other service's origin; and Vite environment changes require
a new frontend build/deploy.
