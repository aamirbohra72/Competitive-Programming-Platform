# Codeforces-Like Platform

A full-stack competitive programming platform built with TypeScript, TurboRepo, Next.js, Express, and Prisma.

## 🏗️ Architecture

```
codeforces-platform/
├── apps/
│   ├── web/              # Next.js frontend (App Router)
│   └── api/              # Express backend
├── packages/
│   ├── db/               # Prisma schema & client
│   ├── auth/             # JWT authentication utilities
│   ├── types/            # Shared TypeScript types
│   └── config/           # ESLint & TypeScript configs
└── turbo.json            # TurboRepo configuration
```

## 🚀 Getting Started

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

### Prerequisites

- Node.js 18+ and npm
- PostgreSQL database
- TurboRepo (installed via npm)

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
```

Use one consistent `JWT_SECRET` everywhere the API loads env from (root `.env` vs `apps/api/.env`). Changing it invalidates existing tokens — users must log in again. The web app must call the same API that issued the token (`NEXT_PUBLIC_API_URL`).

**Interview chatbot (optional):** The `/interview` flow uses **Mistral** from the API for transcription (Voxtral) and chat scoring. Set on the **API** only (never `NEXT_PUBLIC_*`):

```env
MISTRAL_API_KEY="your-mistral-api-key"
# optional overrides:
# MISTRAL_CHAT_MODEL=mistral-small-latest
# MISTRAL_TRANSCRIBE_MODEL=voxtral-mini-latest
```

In **production**, enable the routes explicitly:

```env
INTERVIEW_ENABLED=true
```

If `INTERVIEW_ENABLED` is not `true` in production, `/api/interview/*` returns 503. Development does not require `INTERVIEW_ENABLED`.

The interview has **Practice** (optional PDF and camera) and **Proctored** modes. Proctored mode requires a text-based PDF resume (max 5 MB), working camera and microphone, an audible speaker test, confirmed entire-screen sharing, and fullscreen before the session starts. Browsers that cannot report the selected capture surface cannot enter Proctored mode. The resume text is sent to the configured Mistral service to plan a resume-specific first question; only the derived skills/project context is stored with the session. Follow-up questions probe resume claims and the final report includes skill gaps. At the ten-minute limit, the report uses only answers already submitted; without answers it explicitly says there is insufficient evidence. Neither camera nor screen video is uploaded.

Leaving the tab, losing window focus, or exiting fullscreen for 5 seconds disqualifies the session; disconnecting a required camera, microphone, or screen share also ends it. Copy/paste, right-click, and page text selection are blocked in Proctored mode; five attempts disqualify the session. The API records disqualification as `ABANDONED`. Browser checks cannot prevent switching, reliably detect inspector access, or provide tamper-proof supervision; this is a practice-grade proctoring experience, not a certified exam system. Mobile QR pairing and second-device monitoring are not implemented yet. Apply the checked-in interview resume migration with `npm run db:migrate -w @codeforces/db` before starting the API.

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

### OTP Email Delivery (Production Ready)

- In `production`, SMTP is mandatory. API startup fails fast if SMTP is missing.
- In `development`, if SMTP is not configured, OTP is logged to API console as `[DEV OTP]`.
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

## 📦 Project Structure

### Backend (`apps/api`)

- **Controllers**: Handle HTTP requests and responses
- **Routes**: Define API endpoints
- **Middleware**: Authentication, authorization, error handling
- **Pattern**: Controller → Service → Repository (Prisma)

### Frontend (`apps/web`)

- **App Router**: Next.js 14 App Router structure
- **Pages**: Login, Register, Contests, Challenges, Submissions, Admin
- **Components**: Reusable UI components
- **Lib**: API client, authentication utilities

### Shared Packages

- **`@codeforces/db`**: Prisma client and schema
- **`@codeforces/auth`**: JWT token generation/verification, password hashing
- **`@codeforces/types`**: Shared TypeScript types
- **`@codeforces/config`**: ESLint and TypeScript configurations

## 🔐 Authentication & Authorization

### User Roles

- **ADMIN**: Can create/edit/delete contests and challenges, view all submissions
- **USER**: Can view contests, attempt challenges, submit solutions, view own submissions

### Default Users (from seed)

- **Admin**: `admin@codeforces.com` / `admin123`
- **User**: `user@codeforces.com` / `user123`

## 📡 API Endpoints

### Authentication
- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login user

### Contests
- `GET /api/contests` - Get all contests (with optional status filter)
- `GET /api/contests/:id` - Get contest by ID
- `GET /api/contests/:id/challenges` - Get challenges for a contest
- `POST /api/contests` - Create contest (Admin only)
- `PUT /api/contests/:id` - Update contest (Admin only)
- `DELETE /api/contests/:id` - Delete contest (Admin only)

### Challenges
- `GET /api/challenges/:id` - Get challenge by ID
- `POST /api/challenges` - Create challenge (Admin only)
- `PUT /api/challenges/:id` - Update challenge (Admin only)
- `DELETE /api/challenges/:id` - Delete challenge (Admin only)

### Submissions
- `GET /api/submissions` - Get user's submissions
- `GET /api/submissions/:id` - Get submission by ID
- `POST /api/submissions` - Submit solution
- `GET /api/submissions/admin/all` - Get all submissions (Admin only)

## 🗄️ Database Schema

### Models

- **User**: Authentication and user data
- **Contest**: Contest information with status (UPCOMING, LIVE, ENDED)
- **Challenge**: Problems within contests
- **Submission**: User code submissions with status tracking

### Relationships

- User → Submissions (one-to-many)
- Contest → Challenges (one-to-many)
- Challenge → Submissions (one-to-many)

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
- **Database**: PostgreSQL + Prisma ORM
- **Auth**: JWT (jsonwebtoken)
- **Validation**: Zod
- **Linting**: ESLint + Prettier

## Deploy to Render

The root [render.yaml](render.yaml) Blueprint creates the API, Next.js web service, PostgreSQL database, and a Key Value (Redis) instance. In Render, choose **New > Blueprint** and connect this repository. The Blueprint generates `JWT_SECRET` and prompts for these values:

- `GROQ_API_KEY` for the API
- `CLERK_SECRET_KEY` for both services (use the same Clerk secret in each prompt)
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` for the web service
- `BREVO_API_KEY` and `BREVO_SENDER_EMAIL` for production OTP email. Use a Brevo HTTP API key (`xkeysib-`), not its SMTP key, because Free Render services restrict SMTP ports.

The API applies Prisma migrations and then indexes the Support Companion content before starting; if indexing fails the API still starts and the chatbot hands questions to a TA. Indexing and answering run local AI models, which may not fit in the 512 MB of a Free web service; this has not been measured. Push `render.yaml` and the app changes to your Git provider, then create the Blueprint. Set the Clerk production domain/redirect URLs to the generated web-service URL.

This Blueprint uses Render's Free plans for a test deployment. Free web services spin down after 15 minutes idle, and a Free Postgres database expires 30 days after creation; upgrade the database and services for persistent production use. Payments and Mistral-backed features are disabled until you configure their credentials. Code execution is Docker-based and will remain unavailable on standard Render services, even though the site and API can run. `JUDGE_ENABLED=false` only bypasses the Docker readiness check.

## 📝 Features

### Implemented

✅ User authentication (register/login)  
✅ Role-based access control (ADMIN/USER)  
✅ Contest management (CRUD)  
✅ Challenge management (CRUD)  
✅ Submission system  
✅ Protected routes and API endpoints  
✅ Responsive UI with dark mode support  
✅ Type-safe API calls  
✅ Database seeding with demo data  

### Optional Enhancements (Not Implemented)

- Contest countdown timer
- Submission polling for real-time updates
- Pagination on frontend
- Mock code execution engine
- Admin analytics dashboard
- Code editor with syntax highlighting
- Test case management

## 🔒 Security Notes

- Passwords are hashed using bcryptjs
- JWT tokens for authentication
- Role-based middleware for authorization
- Input validation with Zod
- SQL injection protection via Prisma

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

