# CircuitEDU

CircuitEDU is a browser-based schematic editor and classroom workspace for electronics education. Students can build circuits, manage personal projects, and submit coursework. Teachers can create course assignments and record student grades.

Built with React, TypeScript, SVG, Express, and MongoDB.

> **Project status:** Educational prototype for local development. Authentication and access control require further work before hosting it publicly. See [Current limitations](#current-limitations).

## Features

### Schematic editor

- Place components by clicking or dragging from the symbol library.
- Select, move, rotate, and delete components.
- Connect pins with routed wires and click to place intermediate bends.
- Pan, zoom, reset the viewport, and toggle snapping to a 20-unit grid.
- Edit component labels and values; inspect rotation, position, and pin connections.
- View assignment instructions and component properties in the right inspector.
- Open a generated connectivity netlist from the toolbar.
- Import and save circuit JSON; export SVG and PNG images.
- Automatically load and save assignment or personal-project circuits to MongoDB when a user and project target are available.
- Handle save failures and revision conflicts, and save pending changes before assignment submission.

### Classroom workspace

- Login with existing database accounts and route to student or teacher dashboards.
- Browse courses based on enrollment records.
- Create and reopen personal projects.
- View assignment instructions, due dates, points, and submission information.
- Create assignments for students enrolled in a course.
- Submit an assignment and review student submission records.
- Record grades with validation against the available points.

### Included components

| Category | Components |
| --- | --- |
| Passive | Resistor, capacitor, inductor, SPST switch |
| Semiconductor | Diode, LED |
| Source and reference | DC source, ground |
| Logic | AND gate, OR gate |

The current editor has **10 built-in component types**. KiCad library integration is planned and is not included in this version.

## Technology

| Layer | Stack |
| --- | --- |
| Frontend | React 19, TypeScript, Vite |
| Drawing | React-rendered SVG for circuits; SVG.js for dashboard graphics |
| State | React context and reducers |
| Backend | Express 5, TypeScript, Mongoose |
| Database | MongoDB |
| Tests | Vitest, Testing Library, jsdom |

## Local setup

### Requirements

- Node.js **24.15 or later within v24**, or **v26 or later**, as declared in `package.json`.
- npm.
- A local MongoDB instance or a MongoDB Atlas database.
- A modern desktop browser.

### 1. Install dependencies

```sh
git clone https://github.com/Daqk1/Electrified-Emulators.git
cd Electrified-Emulators
npm ci
npm --prefix backend ci
```

The frontend and backend have separate manifests and lockfiles; install both.

### 2. Configure MongoDB

Create a local `backend/.env` containing your own database connection string:

```dotenv
MONGO_URI=mongodb://127.0.0.1:27017/circuitedu
```

For Atlas, substitute your own connection string, including the database name. Do not publish database credentials or reuse connection strings from source control. Ensure local environment files are excluded from Git before committing configuration changes.

The backend reads `MONGO_URI` from its environment and uses port **5001**. Start it through the provided npm scripts so its working directory is `backend/` and dotenv can locate that file.

### 3. Prepare application data

There is currently no registration screen, seed command, or course/enrollment creation API. Use an existing development database or populate the collections through MongoDB tooling using the schemas in [`backend/models`](backend/models).

Collection names and field casing matter:

| Collection | Purpose and linking fields |
| --- | --- |
| `User` | Accounts: `UserID`, `username`, `password`, `Name`, `email` |
| `Course` | Courses identified by `CourseId` |
| `Enrollments` | Links `userId` to `courseId`; role is `StudentEnrollment` or `TeacherEnrollment` |
| `Assignment` | Per-student assignments linked by `userId`, `courseId`, and `assignmentId` |
| `Personal_project` | Personal projects with `project_id`, `userId`, and `title` |
| `CircuitSubmission` | Saved circuit data, revision, and assignment or project target |

Use the same numeric user and course IDs across linked records. Enrollment records also require `enrollment_state`; use `active` for active enrollments. An account is routed to the teacher dashboard if it has a `TeacherEnrollment` record; otherwise it is routed to the student dashboard.

For local testing, the current login implementation expects the password field to match the submitted password directly. Use disposable development credentials only; password hashing is not implemented.

On startup, the backend synchronizes circuit submission indexes. Use a development database with permission to manage indexes; duplicate existing user/target records may need cleanup before startup succeeds.

### 4. Start the application

From the repository root:

```sh
npm run dev:all
```

Or start the services in separate terminals:

```sh
# Terminal 1: frontend
npm run dev
```

```sh
# Terminal 2: backend
npm --prefix backend run dev
```

```sh
Professor testing account: Jahan_nnn | CMPE110IsSoFun
Student testing account: Xin_Chao | IAmSoLost
```

Open [http://localhost:5173](http://localhost:5173) and sign in with a development account. The backend responds at [http://localhost:5001](http://localhost:5001).

The Vite development server uses port 5173 with strict port checking. The frontend currently calls `http://localhost:5001` directly; there is no configurable API base URL.

## Using the editor

Open a personal project or course assignment from the dashboard. The editor URL identifies its save target:

```text
/editor?assignmentId=<numeric-assignment-id>
/editor?projectId=<personal-project-mongodb-id>
```

Personal projects use the project's MongoDB `_id` in the URL, rather than its numeric `project_id`.

For a standalone editing session, open `/editor` directly. Without a user and target, database autosave is unavailable; use **Export → Save JSON** to keep your work.

1. Click a library component to place it at the view center, or drag it onto the canvas.
2. Select a component to edit its label and value. Use **Rotate 90°** or **R** to rotate it.
3. Click a pin to start a wire, click empty space to add bends, and click another pin to finish. Press Escape to cancel.
4. Use the inspector's **Assignment Details** and **Component Details** tabs to read instructions or inspect the selection.
5. Use **Netlist** to inspect resolved connections. Use **Import** and **Export** for circuit files and images.
6. For coursework, wait for a successful save and select **Submit**. Submission flushes pending circuit saves before marking the assignment submitted.

### Keyboard and mouse controls

| Action | Control |
| --- | --- |
| Select and move | `V` |
| Wire tool | `W` |
| Pan tool | `H` or `Space` |
| Rotate selected component | `R` |
| Delete selection | `Delete` or `Backspace` |
| Cancel wiring or clear selection | `Escape` |
| Pan without changing tools | Middle-button drag or `Alt` + drag |
| Zoom | Mouse wheel or toolbar controls |

Keyboard editing shortcuts are suppressed while typing in form fields or using a dialog. Space selects the Pan tool; it is not a temporary hold-to-pan shortcut.

### Circuit files and autosave

JSON downloads use the `CircuitEDU` project envelope, version `1.0.0`, with a timestamp, components, and wires. The importer also accepts supported metadata-free legacy circuits. Labels, values, positions, rotations, and saved wire routes are preserved; viewport and UI state are not included.

Autosave batches changes after approximately 750 ms and uses revision checks to detect stale writes. If loading fails, editing is paused until retry succeeds. On a save conflict, download your circuit before reloading. Treat JSON downloads as useful backups; browser shutdown cannot guarantee completion of network saves.

## Development commands

Run these from the repository root:

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite frontend |
| `npm --prefix backend run dev` | Start the backend with file watching |
| `npm run dev:all` | Start both services |
| `npm run typecheck` | Check frontend TypeScript |
| `npx tsc --noEmit -p backend/tsconfig.json` | Check backend TypeScript |
| `npm test` | Run frontend tests and backend circuit API tests |
| `npm run test:watch` | Run tests in watch mode |
| `npm run build` | Type-check and build the frontend into `dist/` |
| `npm run preview` | Preview the frontend build on port 4173 |
| `npm run lint` | Currently blocked: ESLint configuration is missing |

Backend tests are included in the root Vitest configuration. `npm --prefix backend test` is a placeholder and does not run them.

`npm run build` produces a frontend bundle only. The backend has no production build/start script. A hosted frontend also needs history fallback to `index.html` for application routes. Preview port 4173 is not currently in the backend CORS allowlist, so database-backed features require configuration changes when using preview.

### Verification snapshot

Checked on **December 1, 2026**, using the installed dependencies:

- **233 tests passed** across 29 test files.
- Frontend and backend TypeScript checks passed.
- Vite production build passed, with a warning about a JavaScript chunk exceeding 500 kB.
- ESLint could not run because `eslint.config.*` is absent.

Tests include circuit logic, geometry, rendering, editor interactions, file handling, persistence behavior, and mocked backend revision checks. These checks do not establish live MongoDB connectivity, full browser compatibility, or production security.

## Repository layout

```text
src/
  core/           Circuit model, geometry, routing, netlist, project validation
  editor/         Canvas interactions, toolbar, inspectors, autosave, dialogs
  render/         SVG symbols, pins, wires, grid, and image export rendering
  state/          Editor context, actions, and reducers
  files/          JSON import and file download handling
  DashBoard/      Student/teacher dashboards, courses, assignments, grading
  logInScreen/    Login interface
  test/           Test setup, fixtures, and reference implementation
backend/
  models/         Mongoose schemas
  server.ts       Express API and MongoDB startup
  circuits.test.ts  Mocked circuit API tests
public/           Branding, fonts, and static assets
evidence/         Historical screenshots and sample circuit artifacts
```

## API overview

Local base URL: `http://localhost:5001`.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/api/login` | Check credentials and return user/role information |
| `GET` | `/api/courses/:userId/:role` | List enrolled courses |
| `GET` | `/api/assignments/:userId/:courseId` | List student assignments |
| `GET` | `/api/assignment-details/:assignmentId/:userId` | Read assignment instructions and metadata |
| `POST` | `/api/assignments` | Create assignment records for enrolled students |
| `GET` | `/api/teacher-assignments/:courseId` | List course assignment records |
| `GET` | `/api/assignment-data/:assignmentId` | List student assignment records with names |
| `PATCH` | `/api/submissions/:assignmentId/:userId/status` | Mark an assignment submitted |
| `PATCH` | `/api/grade/:assignmentId/:userId` | Record a grade |
| `GET` / `POST` | `/api/personal-projects/:userId` / `/api/personal-projects` | List or create personal projects |
| `GET` | `/api/circuits` | Load a circuit using `userId` and `assignmentId` or `projectId` query parameters |
| `PUT` | `/api/circuits` | Save circuit data using a target and expected `revision`; stale writes return 409 |

## Current limitations

- **Authentication and authorization:** Login does not issue a server-verified session or token. API handlers trust client-supplied IDs and do not enforce ownership or teacher permissions. Browser role routing and CORS are not access controls.
- **Passwords:** Login compares stored passwords directly. Hashing, rate limiting, and account recovery are not implemented.
- **Environment handling:** `backend/.env` is tracked in the current repository and `.gitignore` does not exclude environment files. Remove sensitive configuration from tracking and rotate any real credentials that have been exposed before publication.
- **Circuit validation:** JSON imports receive detailed validation, but the circuit save API only checks the top-level arrays and stores mixed component/wire data. It needs equivalent server-side structural validation.
- **Electronics scope:** This is a schematic editor, not an electrical simulator. The netlist describes connectivity; it is not a validated SPICE simulation deck. There is no PCB layout, footprint, or 3D workflow.
- **Component library:** Only the 10 listed built-in types are supported. External component library import is not implemented.
- **Deployment:** API URLs, server port, and allowed origins are hardcoded. Production deployment, database bootstrap, and lint configuration still need work.

## Contributing

Keep changes focused and add meaningful tests for circuit behavior. Run the test suite, TypeScript checks, and frontend build before opening a pull request. For UI changes, check both dashboard screens and the editor so shared styles do not regress.
## License

No repository-wide license file is currently provided. The backend package declares ISC, but that declaration does not establish licensing for the entire repository or its images, fonts, and other assets. Confirm ownership and add an explicit project license before redistributing it.
