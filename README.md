# Competitive Programming Platform

A full-stack learning and competitive programming platform: coding practice and contests, courses,
placement preparation, mock interviews, TA help and a multimodal support chatbot. Built with
TypeScript, TurboRepo, Next.js, Express, Prisma, PostgreSQL (pgvector) and Redis.

**Contents:** [Architecture](#️-architecture) · [Features](#-features) · [Feature details](#-feature-details) ·
[Getting started](#-getting-started) · [API](#-api-overview) · [Deploy](#deploy-to-render) ·
[Support Companion](#support-companion)

## 🏗️ Architecture

```mermaid
%%{init: {"theme": "base"}}%%
flowchart TB
    subgraph BG["System architecture"]
    direction TB
    Users(["👩‍🎓 Learners · 🧑‍🏫 TAs · 🛡️ Admins"])

    subgraph WEB["🖥️ Web app · Next.js 14 · port 3000"]
        direction LR
        W1["Practice, contests<br/>and leaderboard"]
        W2["Courses, roadmaps,<br/>videos, visualizer"]
        W3["Placement, resume,<br/>interview"]
        W4["Support Companion<br/>and TA help"]
        W1 ~~~ W2 ~~~ W3 ~~~ W4
    end

    subgraph API["⚙️ REST API · Express · port 3001"]
        direction LR
        A0["Auth, roles,<br/>rate limits"]
        A1["Contest, judge<br/>and progress services"]
        A2["AI services"]
        A3["Support Companion"]
        A4["Payments and<br/>TA help services"]
        A0 ~~~ A1 ~~~ A2 ~~~ A3 ~~~ A4
    end

    subgraph DATA["🗄️ Data"]
        direction LR
        PG[("PostgreSQL<br/>Prisma + pgvector")]
        RD[("Redis<br/>cache and limits")]
        PG ~~~ RD
    end

    subgraph LOCAL["🧠 Runs on the API host"]
        direction LR
        EMB["Embeddings and<br/>reranker models"]
        OCR["Tesseract OCR"]
        DOCK["Docker judge<br/>JS · Python · Java · C++"]
        EMB ~~~ OCR ~~~ DOCK
    end

    subgraph EXT["☁️ External services"]
        direction LR
        CLERK["Clerk<br/>sign-in"]
        GROQ["Groq<br/>chat, speech, vision"]
        RZP["Razorpay<br/>payments"]
        BREVO["Brevo / SMTP<br/>email"]
        MEDIA["YouTube and<br/>job boards"]
        CLERK ~~~ GROQ ~~~ RZP ~~~ BREVO ~~~ MEDIA
    end

    Users --> WEB
    WEB -->|"HTTPS / JSON / SSE"| API
    WEB -.->|"sign-in, checkout"| EXT
    API --> DATA
    API --> LOCAL
    API --> EXT
    end
    style BG fill:#f8fafc,stroke:#cbd5e1,color:#111827

    classDef user fill:#fde68a,stroke:#b45309,color:#111827
    classDef web fill:#bfdbfe,stroke:#1d4ed8,color:#111827
    classDef api fill:#bbf7d0,stroke:#15803d,color:#111827
    classDef data fill:#ddd6fe,stroke:#6d28d9,color:#111827
    classDef local fill:#fbcfe8,stroke:#be185d,color:#111827
    classDef ext fill:#fed7aa,stroke:#c2410c,color:#111827

    class Users user
    class W1,W2,W3,W4 web
    class A0,A1,A2,A3,A4 api
    class PG,RD data
    class EMB,OCR,DOCK local
    class CLERK,GROQ,RZP,BREVO,MEDIA ext

    style WEB fill:#eff6ff,stroke:#1d4ed8,color:#111827
    style API fill:#f0fdf4,stroke:#15803d,color:#111827
    style DATA fill:#f5f3ff,stroke:#6d28d9,color:#111827
    style LOCAL fill:#fdf2f8,stroke:#be185d,color:#111827
    style EXT fill:#fff7ed,stroke:#c2410c,color:#111827
```

### C4 system context

Who uses the platform and which outside systems it depends on.

```mermaid
%%{init: {"theme": "base"}}%%
flowchart TB
    subgraph BG["C4 level 1: system context"]
    direction TB
    L(["👩‍🎓 <b>Learner</b><br/>[Person]<br/>Practises, studies, asks for help"])
    T(["🧑‍🏫 <b>Teaching assistant</b><br/>[Person]<br/>Answers help requests"])
    AD(["🛡️ <b>Admin</b><br/>[Person]<br/>Manages contests, checks chatbot health"])

    SYS["<b>Competitive Programming Platform</b><br/>[Software system]<br/>Coding, courses, placement and support"]

    CLERK["<b>Clerk</b><br/>[External system]<br/>Sign-in"]
    GROQ["<b>Groq</b><br/>[External system]<br/>Chat, speech, vision"]
    RZP["<b>Razorpay</b><br/>[External system]<br/>Payments"]
    MAIL["<b>Brevo / SMTP</b><br/>[External system]<br/>Email"]
    MEDIA["<b>YouTube and job boards</b><br/>[External system]<br/>Videos and jobs"]

    L -->|"uses"| SYS
    T -->|"replies through"| SYS
    AD -->|"administers"| SYS
    SYS -->|"verifies users"| CLERK
    SYS -->|"asks models"| GROQ
    SYS -->|"takes payments"| RZP
    SYS -->|"sends mail"| MAIL
    SYS -->|"reads content"| MEDIA
    end

    classDef person fill:#fde68a,stroke:#b45309,color:#111827
    classDef system fill:#93c5fd,stroke:#1d4ed8,color:#111827,stroke-width:3px
    classDef external fill:#e9d5ff,stroke:#7e22ce,color:#111827

    class L,T,AD person
    class SYS system
    class CLERK,GROQ,RZP,MAIL,MEDIA external

    style BG fill:#eef2ff,stroke:#a5b4fc,color:#111827
```

### Layered architecture

How a request travels through the code, from the page down to storage.

```mermaid
%%{init: {"theme": "base"}}%%
flowchart TB
    subgraph BG["Layers"]
    direction TB
    L1["<b>1. Presentation</b><br/>apps/web: Next.js pages and components"]
    L2["<b>2. API gateway and middleware</b><br/>CORS · authentication · roles · rate limits · error handling"]
    L3["<b>3. Routes and controllers</b><br/>request validation and HTTP or SSE responses"]
    L4["<b>4. Services and jobs</b><br/>judge · companion · interview · payments · TA help · contest lifecycle"]
    L5["<b>5. Data access and adapters</b><br/>Prisma client · Redis client · local AI models · provider APIs"]
    L6[("<b>6. Storage</b><br/>PostgreSQL with pgvector · Redis")]
    L1 ==> L2 ==> L3 ==> L4 ==> L5 ==> L6
    end

    classDef one fill:#bfdbfe,stroke:#1d4ed8,color:#111827
    classDef two fill:#fecaca,stroke:#b91c1c,color:#111827
    classDef three fill:#fed7aa,stroke:#c2410c,color:#111827
    classDef four fill:#bbf7d0,stroke:#15803d,color:#111827
    classDef five fill:#fbcfe8,stroke:#be185d,color:#111827
    classDef six fill:#ddd6fe,stroke:#6d28d9,color:#111827

    class L1 one
    class L2 two
    class L3 three
    class L4 four
    class L5 five
    class L6 six

    style BG fill:#f0fdfa,stroke:#5eead4,color:#111827
```

### Deployment architecture (Render)

What [render.yaml](render.yaml) creates. It is a test setup on Free plans: code execution and payments
are switched off.

```mermaid
%%{init: {"theme": "base"}}%%
flowchart TB
    subgraph BG["Deployment"]
    direction TB
    GIT["📦 Git repository"]
    BROWSER["🌐 User's browser"]

    subgraph RENDER["☁️ Render · Oregon"]
        direction TB
        WEB["<b>codeforces-web</b><br/>Web service · Next.js"]
        API["<b>codeforces-api</b><br/>Web service · Express<br/>on start: migrate, index content, serve"]
        KV[("<b>codeforces-redis</b><br/>Key Value")]
        DB[("<b>codeforces-db</b><br/>PostgreSQL")]
    end

    SAAS["🔌 Clerk · Groq · Brevo"]

    GIT -.->|"Blueprint deploy"| RENDER
    BROWSER -->|"HTTPS pages"| WEB
    BROWSER -->|"HTTPS API calls"| API
    API --> KV
    API --> DB
    API -->|"HTTPS"| SAAS
    WEB -->|"sign-in"| SAAS
    end

    classDef source fill:#fde68a,stroke:#b45309,color:#111827
    classDef client fill:#bfdbfe,stroke:#1d4ed8,color:#111827
    classDef service fill:#bbf7d0,stroke:#15803d,color:#111827
    classDef store fill:#ddd6fe,stroke:#6d28d9,color:#111827
    classDef saas fill:#fed7aa,stroke:#c2410c,color:#111827

    class GIT source
    class BROWSER client
    class WEB,API service
    class KV,DB store
    class SAAS saas

    style RENDER fill:#ffffff,stroke:#94a3b8,color:#111827
    style BG fill:#fff1f2,stroke:#fda4af,color:#111827
```

### Support chatbot flow

```mermaid
%%{init: {"theme": "base"}}%%
flowchart TD
    subgraph BG["Support chatbot flow"]
    direction TB
    Q(["Signed-in learner asks"]) --> RL{"Within rate limit?"}
    RL -->|No| STOP["429: try later"]
    RL -->|Yes| TYPE{"Screenshot?"}
    TYPE -->|Yes| OCR["Local OCR and<br/>keyword routing"]
    TYPE -->|No| MEM["Load chat memory"]
    MEM --> ROUTE{"Topic router"}
    ROUTE -->|"Payment, refund,<br/>technical, account"| HUMAN["🧑‍🏫 Human TA<br/>text or call request"]
    ROUTE -->|"Off topic"| REFUSE["Polite redirect<br/>no LLM call"]
    ROUTE -->|"Course, career,<br/>placement"| RAG["pgvector search<br/>and reranking"]
    RAG --> CACHE{"Cached answer?"}
    CACHE -->|Yes| OUT["Answer with sources"]
    CACHE -->|No| LLM["Groq LLM<br/>streamed"]
    LLM --> OUT
    LLM -.->|"Failure or daily cap"| FALL["Verified excerpt<br/>and TA handoff"]
    OCR --> LOCAL["Catalog facts, with TA<br/>handoff when needed"]
    end
    style BG fill:#fffbeb,stroke:#fcd34d,color:#111827

    classDef start fill:#fde68a,stroke:#b45309,color:#111827
    classDef check fill:#bfdbfe,stroke:#1d4ed8,color:#111827
    classDef work fill:#ddd6fe,stroke:#6d28d9,color:#111827
    classDef good fill:#bbf7d0,stroke:#15803d,color:#111827
    classDef human fill:#fed7aa,stroke:#c2410c,color:#111827
    classDef stop fill:#fecaca,stroke:#b91c1c,color:#111827

    class Q start
    class RL,TYPE,ROUTE,CACHE check
    class OCR,MEM,RAG,LLM work
    class OUT,LOCAL good
    class HUMAN,FALL human
    class STOP,REFUSE stop
```

### Entity relationship diagram

The main database relationships, from [schema.prisma](packages/db/prisma/schema.prisma). Colours show
the domain: blue users, green coding, purple learning, pink interview, orange payments, yellow support.
`OTP`, `RazorpayWebhookEvent` and `CompanionChunk` have no relations and are omitted.

![Entity relationship diagram](docs/diagrams/entity-relationship.svg)

Select the image to zoom. Edit [the diagram source](docs/diagrams/entity-relationship.mmd) and
regenerate the SVG with the command at the top of that file.

### Business Motivation Model (BMM)

Why the platform exists and what guides it. The vision, mission and goals are inferred from the
features, so adjust them to match your business plan.

```mermaid
%%{init: {"theme": "base"}}%%
flowchart TB
    subgraph BG["Business Motivation Model"]
    direction TB
    subgraph INF["🌍 Influencers"]
        I1["Learners need practice<br/>and placement help"]
        I2["LLM cost and<br/>provider outages"]
        I3["Limited TA time"]
        I1 ~~~ I2 ~~~ I3
    end

    subgraph ENDS["🎯 Ends: what we want"]
        V["Vision<br/>Learners become job-ready"]
        G1["Goal<br/>Stronger coding skills"]
        G2["Goal<br/>Placement readiness"]
        G3["Goal<br/>Fast, trusted support"]
        V --> G1 & G2 & G3
    end

    subgraph MEANS["🛠️ Means: how we get there"]
        M["Mission<br/>Learning, practice and support<br/>in one platform"]
        S1["Strategy<br/>Practice and contests"]
        S2["Strategy<br/>Courses and mock interviews"]
        S3["Strategy<br/>AI first, human when needed"]
        T1["Tactics<br/>Docker judge, hints, leaderboard"]
        T2["Tactics<br/>Roadmaps, resume tailoring,<br/>voice interview"]
        T3["Tactics<br/>Retrieval, caching,<br/>TA queue"]
        M --> S1 & S2 & S3
        S1 --> T1
        S2 --> T2
        S3 --> T3
    end

    subgraph DIR["📜 Directives: the guardrails"]
        P["Policy<br/>Humans handle payments,<br/>refunds and accounts"]
        R1["Rule<br/>Chat: 20 per user and<br/>100 per IP each hour"]
        R2["Rule<br/>Daily LLM call cap"]
        R3["Rule<br/>Chat memory expires<br/>after 30 days"]
        P ~~~ R1 ~~~ R2 ~~~ R3
    end

    INF -->|"assessed as"| ENDS
    MEANS -->|"achieves"| ENDS
    DIR -->|"governs"| MEANS
    end
    style BG fill:#f7fee7,stroke:#bef264,color:#111827

    classDef inf fill:#fecaca,stroke:#b91c1c,color:#111827
    classDef ends fill:#bbf7d0,stroke:#15803d,color:#111827
    classDef means fill:#bfdbfe,stroke:#1d4ed8,color:#111827
    classDef dir fill:#fde68a,stroke:#b45309,color:#111827

    class I1,I2,I3 inf
    class V,G1,G2,G3 ends
    class M,S1,S2,S3,T1,T2,T3 means
    class P,R1,R2,R3 dir

    style INF fill:#fef2f2,stroke:#b91c1c,color:#111827
    style ENDS fill:#f0fdf4,stroke:#15803d,color:#111827
    style MEANS fill:#eff6ff,stroke:#1d4ed8,color:#111827
    style DIR fill:#fffbeb,stroke:#b45309,color:#111827
```

### Business process: TA help request

BPMN-style view with one lane per participant. Labels in capitals are the stored request status.

```mermaid
%%{init: {"theme": "base"}}%%
flowchart TB
    subgraph BG["TA help request"]
    direction TB
    subgraph LEARNER["👩‍🎓 Learner"]
        START(("Start")) --> ASK["Ask a question"]
        FORM["Submit TA request<br/>text or video"]
        CHECK{"Satisfied?"}
        DONE(("End"))
    end

    subgraph BOT["🤖 Support Companion"]
        CAN{"Can answer?"}
        ANSWER["Answer with sources"]
        OFFER["Offer TA handoff"]
    end

    subgraph TA["🧑‍🏫 Teaching assistant"]
        QUEUE["Queue<br/>WAITING"]
        CLAIM["Claim<br/>CLAIMED"]
        REPLY["Reply<br/>REPLIED"]
        POOL["Open pool<br/>OPEN_POOL"]
    end

    ASK --> CAN
    CAN -->|Yes| ANSWER
    CAN -->|No| OFFER
    ANSWER --> DONE
    OFFER --> FORM
    FORM --> QUEUE --> CLAIM --> REPLY --> CHECK
    CHECK -->|"Feedback given<br/>RESOLVED"| DONE
    CHECK -->|"Follow-up"| REPLY
    CLAIM -.->|"Released"| POOL
    POOL -.-> CLAIM
    end
    style BG fill:#fdf4ff,stroke:#f0abfc,color:#111827

    classDef event fill:#fde68a,stroke:#b45309,color:#111827
    classDef learner fill:#bfdbfe,stroke:#1d4ed8,color:#111827
    classDef bot fill:#ddd6fe,stroke:#6d28d9,color:#111827
    classDef ta fill:#fed7aa,stroke:#c2410c,color:#111827

    class START,DONE event
    class ASK,FORM,CHECK learner
    class CAN,ANSWER,OFFER bot
    class QUEUE,CLAIM,REPLY,POOL ta

    style LEARNER fill:#eff6ff,stroke:#1d4ed8,color:#111827
    style BOT fill:#f5f3ff,stroke:#6d28d9,color:#111827
    style TA fill:#fff7ed,stroke:#c2410c,color:#111827
```

### Sequence diagram: code submission

```mermaid
%%{init: {"theme": "base", "themeVariables": {"actorBkg": "#bfdbfe", "actorBorder": "#1d4ed8", "actorTextColor": "#111827", "signalColor": "#374151", "signalTextColor": "#111827", "noteBkgColor": "#fde68a", "noteBorderColor": "#b45309", "activationBkgColor": "#ddd6fe", "activationBorderColor": "#6d28d9"}}}%%
sequenceDiagram
    autonumber
    box rgb(255, 247, 237) Code submission
    actor L as Learner
    participant W as Web app
    participant A as REST API
    participant D as PostgreSQL
    participant J as Docker judge
    end

    L->>W: Submit code
    W->>A: POST /submissions
    rect rgb(219, 234, 254)
        Note over A,D: Accept
        A->>A: Check language, contest rules and judge capacity
        A->>D: Save submission as PENDING
        A-->>W: 201 Created
    end
    rect rgb(220, 252, 231)
        Note over A,J: Judge in the background
        A->>J: Run test cases
        J-->>A: Verdict and score
        A->>D: Save result, plus a hint if wrong
        opt Accepted
            A->>D: Save accepted solution
            A->>D: Update leaderboard if the contest counts it
        end
    end
    rect rgb(243, 232, 255)
        Note over W,A: Show result
        loop Until no longer PENDING
            W->>A: GET /submissions/:id
            A-->>W: Status
        end
        W-->>L: Verdict, score and hint
    end
```

### Repository layout

```
codeforces-platform/
├── apps/
│   ├── web/              # Next.js frontend (App Router)
│   └── api/              # Express backend (routes → controllers → services → Prisma)
│       └── judge/        # Docker image for code execution
├── packages/
│   ├── db/               # Prisma schema, migrations, seed
│   ├── auth/             # JWT utilities
│   ├── types/            # Shared TypeScript types
│   └── config/           # ESLint & TypeScript configs
├── render.yaml           # Render Blueprint
└── turbo.json            # TurboRepo configuration
```

## ✨ Features

### 🏆 Coding and contests
- Problem practice with a code editor, AI hints and saved accepted solutions.
- Docker-isolated judge for JavaScript, Python, Java and C++, plus JavaScript function and React component challenges.
- Practice, rated and unrated contests with registration and automatic status changes.
- Submission history, contest and overall leaderboards, and public profiles.
- DSA sheet with progress tracking.

### 📚 Learning
- Course catalog, tutorials, assignments, MCQs and learning progress with streaks.
- FDE bootcamp with enrollment and assessments.
- AI course generator from a topic or PDF.
- Step-by-step visualizer for DSA and low-level design.
- Career roadmaps, YouTube-based video playlists and certificate PDF download.
- AI-assisted blog and project ideas.

### 💼 Placement preparation
- Career hub with job listings from external job boards and application tracking.
- Resume builder with PDF import and export, AI suggestions and job-description tailoring.
- Mock interviews with voice answers, scoring and reports, including proctored modes.
- Communication practice with AI scenarios and coaching.

### 🤝 Support
- Multimodal Support Companion: text and screenshot questions, streaming answers with sources and chat memory.
- TA help queue: text or video-call requests, TA claim and reply, status tracking and feedback.

### 💳 Accounts and administration
- Sign-in with Clerk; roles are `USER`, `TA` and `ADMIN`.
- Razorpay checkout with webhook verification, enrollments, billing history and course gift sharing.
- Admin management of contests and challenges, and a chatbot status endpoint.

### 🚧 Present in the UI but not fully wired
- **Affiliate program:** tracking and verification are not configured; no data is stored.
- **Referral invites:** the form validates and confirms, but the invite is not saved or sent.
- **Dynamic narration:** not configured; the visualizer uses its authored captions.

## 🧾 Feature details

### JD-based resume tailoring

Open **Placement Support > My Resume > Tailor to Job Description**:

1. Build/import your original resume, then paste a job description (100-20,000 characters).
2. Sign in, review the AI-provider disclosure, and explicitly agree before generating suggestions.
3. Review the before/after edits and supporting resume evidence. Missing qualifications appear as gaps,
   not invented skills or experience. Select only accurate edits and choose **Apply selected changes**.
4. Switch between **Original** and **Tailored**, refine the draft, and download the active version as PDF.
   Tailored downloads use a `-tailored-resume.pdf` filename suffix.

The API requires its existing server-only `GROQ_API_KEY` and uses `GROQ_CHAT_MODEL` when configured.
`POST /api/careers/resume/tailor` requires authentication. It shares a Redis-backed limit with
`/resume/suggest` of 10 calls per user (per IP when signed out) and 50 per IP per hour; both
return 503 if Redis is unavailable. Unavailable AI returns an explicit error
rather than a heuristic "tailored" resume. No new dependency or database migration is needed.
Tailoring requests use JSON output mode and an explicit edit contract. Unchanged suggestions are
omitted with a warning; edits with invalid targets, unsupported skills, or mismatched source text
are still rejected. If Groq cannot produce JSON in JSON mode, tailoring retries once without that mode
and validates the result against the same rules. Provider diagnostics log only static reasons, HTTP
status, and schema codes, not provider responses, resumes, or JDs.

Only the original and latest tailored draft are retained, in user-scoped storage in the current browser.
There is no account/cloud synchronization, and clearing browser data removes drafts. Shared-device users
can access browser storage. The professional content and JD are sent to Groq with contact fields excluded
and known contact values redacted from free text; remove sensitive information before submitting.
AI evidence references do not guarantee factual accuracy: manually verify every claim.

V1 supports summary/bullet rewrites and reordering existing skills/tools. It does not import JDs from files
or URLs, create missing qualifications, save multiple job versions, or guarantee an ATS score. Original
edits/import/generic suggestions invalidate an existing tailoring session after confirmation; generic
suggestions and import are disabled on the Tailored view to avoid replacing the draft.

## 🚀 Getting Started

### Prerequisites

- Node.js 18+ and npm
- PostgreSQL with the pgvector extension
- Redis (needed by the Support Companion and resume AI)
- Docker (needed for code execution)
- A Clerk application (sign-in) and a Groq API key (AI features)

### Installation

1. **Clone and install dependencies:**

```bash
npm install
```

2. **Set up environment variables:**

Create `.env` files in the following locations:

**Option 1: Root `.env` (recommended for database operations):**
```env
DATABASE_URL="postgresql://user:password@localhost:5432/codeforces?schema=public"
PORT=3001
JWT_SECRET="your-secret-key-change-in-production"
JWT_EXPIRES_IN="7d"
NODE_ENV="development"
NEXT_PUBLIC_API_URL=http://localhost:3001/api
REDIS_URL=redis://127.0.0.1:6379
GROQ_API_KEY="your-groq-api-key"
CLERK_SECRET_KEY="your-clerk-secret-key"
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="your-clerk-publishable-key"
```

Optional integrations (`RAZORPAY_*`, `YOUTUBE_API_KEY`, `BREVO_*`) are listed in [apps/api/.env.example](apps/api/.env.example).

Use one consistent `JWT_SECRET` everywhere the API loads env from (root `.env` vs `apps/api/.env`). Changing it invalidates existing tokens — users must log in again. The web app must call the same API that issued the token (`NEXT_PUBLIC_API_URL`).

**Mock interview (optional):** The `/interview` flow uses **Groq** from the API for transcription and chat scoring. Set the key on the **API** only (never `NEXT_PUBLIC_*`):

```env
GROQ_API_KEY="your-groq-api-key"
# optional overrides:
# GROQ_CHAT_MODEL=openai/gpt-oss-20b
# GROQ_TRANSCRIBE_MODEL=whisper-large-v3-turbo
```

In **production**, enable the routes explicitly:

```env
INTERVIEW_ENABLED=true
```

If `INTERVIEW_ENABLED` is not `true` in production, `/api/interview/*` returns 503. Development does not require `INTERVIEW_ENABLED`.

The interview has **Practice** (optional PDF and camera) and **Proctored** modes. Proctored mode requires a text-based PDF resume (max 5 MB), working camera and microphone, an audible speaker test, confirmed entire-screen sharing, and fullscreen before the session starts. Browsers that cannot report the selected capture surface cannot enter Proctored mode. The resume text is sent to the configured Groq service to plan a resume-specific first question; only the derived skills/project context is stored with the session. Follow-up questions probe resume claims and the final report includes skill gaps. At the ten-minute limit, the report uses only answers already submitted; without answers it explicitly says there is insufficient evidence. Neither camera nor screen video is uploaded.

Leaving the tab, losing window focus, or exiting fullscreen for 5 seconds disqualifies the session; disconnecting a required camera, microphone, or screen share also ends it. Copy/paste, right-click, and page text selection are blocked in Proctored mode; five attempts disqualify the session. The API records disqualification as `ABANDONED`. Browser checks cannot prevent switching, reliably detect inspector access, or provide tamper-proof supervision; this is a practice-grade proctoring experience, not a certified exam system. **Proctored Plus** (requires a resume) also pairs a phone as a second camera; its scheduled snapshots are sent to a Groq vision model, and repeated warnings disqualify the session. Apply the checked-in interview resume migration with `npm run db:migrate -w @codeforces/db` before starting the API.

**Interview DB tables:** If `POST /api/interview/sessions` returns **500** (or **503** with “missing tables”), apply the schema to Postgres:

```bash
npm run db:push
```

Use the same `DATABASE_URL` as the API (`apps/api/.env` or root `.env`). If `npm run db:migrate` fails on a shadow database error, `db:push` is fine for local dev to add `InterviewSession` / `InterviewTurn`.

**Option 2: Separate files:**

**`apps/api/.env`:**
```env
PORT=3001
DATABASE_URL="postgresql://user:password@localhost:5432/codeforces?schema=public"
JWT_SECRET="your-secret-key-change-in-production"
JWT_EXPIRES_IN="7d"
NODE_ENV="development"
SMTP_HOST="smtp.gmail.com"
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER="your-email@gmail.com"
SMTP_PASS="your-app-password"
SMTP_FROM="Codeforces <noreply@yourdomain.com>"
```

**`apps/web/.env.local`:**
```env
NEXT_PUBLIC_API_URL=http://localhost:3001/api
```

### Email delivery

- In `production`, email must be configured (`BREVO_API_KEY` + `BREVO_SENDER_EMAIL`, or SMTP). API startup fails fast if it is missing.
- In `development`, email is optional.
- For Gmail, use an **App Password** (not account password), and prefer `SMTP_PORT=587` + `SMTP_SECURE=false`.
- If your provider uses SSL on 465, set `SMTP_PORT=465` and `SMTP_SECURE=true`.
- Ensure `SMTP_FROM` uses a verified sender/domain for your provider.

**Note:** The seed script will look for `DATABASE_URL` in both the root `.env` and `apps/api/.env` files.

3. **Set up the database:**

```bash
# Generate Prisma client
npm run db:generate

# Run migrations (applies InterviewSession / InterviewTurn when present)
npm run db:migrate

# Seed the database
npm run db:seed
```

4. **Start development servers:**

```bash
# Start both frontend and backend
npm run dev
```

The application will be available at:
- Frontend: http://localhost:3000
- Backend API: http://localhost:3001

## 🔐 Authentication & Authorization

Users sign in with Clerk; `POST /api/auth/clerk-exchange` returns the API's JWT. The older password and OTP logins are disabled.

- **ADMIN**: manages contests and challenges, views all submissions and chatbot status.
- **TA**: claims and answers TA help requests.
- **USER**: learns, practises, competes and requests help.

The seed creates `admin@codeforces.com` (ADMIN) and `user@codeforces.com` (USER) records without passwords. Signing in through Clerk with a matching email links to that record.

## 📡 API Overview

All paths start with `/api`. The route files in [apps/api/src/routes](apps/api/src/routes) are the full reference.

| Base path | Purpose |
|---|---|
| `/auth` | Clerk token exchange |
| `/contests`, `/challenges` | Contests, registration and problems |
| `/execute`, `/submissions` | Run code and submit solutions |
| `/leaderboard` | Rankings and public profiles |
| `/courses`, `/progress`, `/videos` | Courses, learning progress and playlists |
| `/careers`, `/communication`, `/interview` | Placement preparation |
| `/projects`, `/blog` | Project ideas and articles |
| `/companion` | Chat, screenshot questions, history, status |
| `/ta-help` | TA request queue |
| `/payments` | Razorpay orders, verification, webhook, enrollments |
| `/health`, `/ready` | Liveness and readiness checks |

## 🗄️ Database Schema

See [schema.prisma](packages/db/prisma/schema.prisma). The main groups are:

- **Coding:** `User`, `Contest`, `ContestRegistration`, `Challenge`, `ChallengeTestCase`, `Submission`, `AcceptedSolution`, `LeaderboardEntry`
- **Learning:** `Course`, `Unit`, `Topic`, `MCQ`, `Progress`, `CourseLearningProgress`, `CourseLearningItem`, `LearningStreak`
- **Interview:** `InterviewSession`, `InterviewTurn`, `InterviewMobileMonitor`
- **Payments:** `PaymentOrder`, `RazorpayWebhookEvent`, `Enrollment`
- **Support:** `TaHelpRequest`, `TaHelpReply`, `CompanionSession`, `CompanionMessage`, `CompanionChunk`

## 🛠️ Development

### Available Scripts

```bash
# Development
npm run dev              # Start all apps in dev mode

# Building
npm run build            # Build all apps

# Database
npm run db:generate      # Generate Prisma client
npm run db:migrate       # Run migrations
npm run db:seed          # Seed database
npm run db:studio        # Open Prisma Studio

# Code Quality
npm run lint             # Lint all packages
npm run format           # Format code with Prettier
```

### Tech Stack

- **Monorepo**: TurboRepo
- **Language**: TypeScript (strict mode)
- **Backend**: Express.js
- **Frontend**: Next.js 14 (App Router)
- **Database**: PostgreSQL + Prisma ORM + pgvector, Redis
- **Auth**: Clerk + JWT (jsonwebtoken)
- **AI**: Groq, Transformers.js (local embeddings and reranking), Tesseract OCR
- **Payments**: Razorpay
- **Validation**: Zod
- **Linting**: ESLint + Prettier

## Deploy to Render

The root [render.yaml](render.yaml) Blueprint creates the API, Next.js web service, PostgreSQL database, and a Key Value (Redis) instance. In Render, choose **New > Blueprint** and connect this repository. The Blueprint generates `JWT_SECRET` and prompts for these values:

- `GROQ_API_KEY` for the API
- `CLERK_SECRET_KEY` for both services (use the same Clerk secret in each prompt)
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` for the web service
- `BREVO_API_KEY` and `BREVO_SENDER_EMAIL` for production email. Use a Brevo HTTP API key (`xkeysib-`), not its SMTP key, because Free Render services restrict SMTP ports.

The API applies Prisma migrations and then indexes the Support Companion content before starting; if indexing fails the API still starts and the chatbot hands questions to a TA. Indexing and answering run local AI models, which may not fit in the 512 MB of a Free web service; this has not been measured. Push `render.yaml` and the app changes to your Git provider, then create the Blueprint. Set the Clerk production domain/redirect URLs to the generated web-service URL.

This Blueprint uses Render's Free plans for a test deployment. Free web services spin down after 15 minutes idle, and a Free Postgres database expires 30 days after creation; upgrade the database and services for persistent production use. Payments are disabled until you configure Razorpay credentials. Code execution is Docker-based and will remain unavailable on standard Render services, even though the site and API can run. `JUDGE_ENABLED=false` only bypasses the Docker readiness check.

## 🔒 Security Notes

- Sign-in is handled by Clerk; the API exchanges the Clerk token for its own JWT
- Role-based middleware for authorization
- Input validation with Zod
- SQL injection protection via Prisma
- User code runs in an isolated Docker container

## 📄 License

MIT

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Run linting and tests
5. Submit a pull request

## 📞 Support

For issues and questions, please open an issue on the repository.

### Support Companion

Signed-in learners can ask about course information, career guidance, and placements.
Payment, billing, refunds, technical issues, and other support are routed to human TA
text or call requests; the chatbot cannot approve or perform payments or refunds.
Existing checkout is unchanged. A video request records a preferred slot; it does not
automatically schedule or start a call.

AI chat requires Redis (`REDIS_URL`, default `redis://127.0.0.1:6379`) and Groq
(`GROQ_API_KEY`). If Redis is unavailable, chat fails closed but TA requests remain
available. Chat is limited to 20 messages per signed-in user and 100 per IP per hour,
including cached and human-routing responses. Exact AI answers are cached per user for
10 minutes; avoid putting passwords, payment details, or other sensitive information
in chat. Topic routing uses keyword checks and AI instructions, not a perfect
classifier. Run `npm run test:companion -w @codeforces/api` for
focused checks; set `COMPANION_TEST_REDIS_URL` and `REDIS_URL` to the same isolated
Redis instance to include the rate-limit integration checks. The model defaults to
`openai/gpt-oss-20b`; override it with `GROQ_CHAT_MODEL`.

**Operations.** If Groq fails, times out (`COMPANION_LLM_TIMEOUT_MS`, default 15 s) or
returns an invalid answer, learners get the closest verified content and a TA handoff
instead of an error. A rejected key or missing model (or three consecutive failures)
pauses model calls for 60 seconds. `COMPANION_DAILY_LLM_LIMIT` (default 500) caps calls
per UTC day. Text answers stream as server-sent events (`token`, then `done`) when the
request sends `Accept: text/event-stream`; otherwise the API returns JSON. Reverse
proxies must not buffer these responses. Admins can read `GET /api/companion/status` for key and model health,
index size, circuit state, calls used and today's counters. Alert on `companion.alert`
log events. Circuit state is per API process.

**Knowledge and retrieval.** Answers are grounded in public content only (course
catalog, course details, roadmaps), stored in PostgreSQL with pgvector. Content is
split at topic changes (similarity chunking), embedded locally with
`all-MiniLM-L6-v2`, searched by cosine similarity, then reranked locally with
`ms-marco-MiniLM-L-6-v2`; passages below the relevance cut-off are dropped. If nothing
relevant remains for a course question, the bot says so without calling Groq. Build or
refresh the index after content changes with
`npm run companion:ingest -w @codeforces/api`, and check it with
`npm run eval:retrieval -w @codeforces/api`. The models download on first use; behind a
TLS-inspecting proxy, set `NODE_EXTRA_CA_CERTS` to your CA bundle.

**Memory.** Signed-in chats are stored for 30 days so follow-up questions work.
Messages that appear to contain credentials, payment, or personal details are replaced
with a placeholder. Learners can delete their history from the chat panel
(`DELETE /api/companion/memory`); expired messages are purged hourly.

The coordinator selects course, career, and placement specialists. Mixed requests
receive available guidance plus a human handoff for payment, refund, or technical
issues. One PNG/JPEG screenshot (up to 2 MB and 4 megapixels) can accompany a
question. English OCR runs locally using bundled Tesseract data; the screenshot and
recognized text are not sent to Groq, cached, or included in TA requests. Screenshot
answers use limited local keyword matching and trusted catalog facts, not visual AI;
unreadable text or ambiguous questions may require clarification. Human escalation
requires the learner to submit the TA form, and screenshots are not attached.

Run `npm run eval:companion -w @codeforces/api` for the maintained routing and
escalation examples. Completed chat and screenshot requests emit structured
`companion.request` events with route, specialist labels, outcome, duration, and
retrieval metrics (chunk count, top score, history length, whether Groq was called);
the events do not include messages, screenshot content, user IDs, or IP addresses.
Screenshot questions do not use vector retrieval. Live job listings can become outdated.

The database needs pgvector (enabled by migration `20261230131000_enable_pgvector`; on
Neon this is per database). Run `npm run db:migrate`, verify with
`npm run check:pgvector -w @codeforces/api`, then run the ingest command above.

