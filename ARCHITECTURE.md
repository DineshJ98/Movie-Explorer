# Movie Explorer Architecture

This guide describes the code currently in the repository. Mermaid diagrams render in GitHub and in Markdown previews that support Mermaid.

## 1. Application structure and route tree

```mermaid
flowchart TB
    Browser["Browser"]
    HTML["index.html<br/>root element and metadata"]
    ThemeInit["public/theme-init.js<br/>sets stored theme before first paint"]
    Main["src/main.tsx<br/>React StrictMode"]
    ThemeProvider["AppThemeProvider<br/>MUI ThemeProvider + CssBaseline"]
    AuthProvider["AuthProvider<br/>session, account, login, logout"]
    Router["React Router"]

    Browser --> HTML
    HTML -->|"loads before the app"| ThemeInit
    HTML -->|"loads the module entry"| Main
    Main --> ThemeProvider --> AuthProvider --> Router

    subgraph PublicRoutes["Public routes"]
        Root["/"]
        Login["/login<br/>LoginPage"]
        Callback["/auth/callback<br/>AuthCallbackPage"]
        NotFound["*<br/>NotFoundPage"]
    end

    subgraph AppRoute["Shared application route"]
        MovieProvider["MovieProvider<br/>catalog/search state"]
        Layout["AppLayout"]
        AppBar["AppBarHeader<br/>navigation, account menu, theme toggle"]
        Outlet["Outlet"]
        MovieProvider --> Layout
        Layout --> AppBar
        Layout --> Outlet
    end

    subgraph ProtectedPages["Protected child routes"]
        Guard["ProtectedRoute<br/>loading spinner or redirect to /login"]
        Dashboard["/dashboard<br/>DashboardPage"]
        Details["/dashboard/:id<br/>MovieDetailsPage"]
        Favorites["/favorites<br/>FavoritesPage placeholder"]
        Guard --> Dashboard
        Guard --> Details
        Guard --> Favorites
    end

    Router --> Root
    Root -->|"replace redirect"| Guard
    Router --> Login
    Router --> Callback
    Router --> MovieProvider
    Outlet --> Guard
    Router --> NotFound

    subgraph SharedState["Shared state and presentation"]
        ThemeState["ThemeContext<br/>light/dark mode"]
        AuthState["AuthContext<br/>AuthStatus, account, sessionId"]
        MovieState["MovieContext<br/>query, results, paging, status"]
        ThemeState --> ThemeProvider
        AuthState --> AuthProvider
        MovieState --> MovieProvider
    end

    ThemeToggle["ThemeToggle"] --> ThemeState
    AppBar --> AuthState
    Guard --> AuthState
    Login --> AuthState
    Callback --> AuthState
    Dashboard --> MovieState
    Search["SearchBar"] --> Dashboard
    Grid["MovieGrid + MovieCard + skeletons"]
    Paging["LoadMoreButton + EmptyState"]
    Dashboard --> Grid
    Dashboard --> Paging
    MovieCard -->|"link to movie id"| Details
    Details --> DetailsHook["useMovieDetails"]
    Details --> DetailUI["DetailSkeleton, CastList,<br/>ExpandableText, disabled FavoriteButton"]
```

### Route behavior

| Route | Access | Current behavior |
| --- | --- | --- |
| `/` | Public redirect | Replaces the URL with `/dashboard`; the protected route then checks authentication. |
| `/login` | Public | Starts TMDB's redirect-based sign-in. |
| `/auth/callback` | Public | Handles TMDB's approval query parameters and finishes sign-in. |
| `/dashboard` | Protected | Shows weekly trending movies or debounced search results. |
| `/dashboard/:id` | Protected | Loads the detail by ID; it does not depend on the dashboard list being preloaded. |
| `/favorites` | Protected | Placeholder page; account-backed favorites are not implemented. |
| `*` | Public | Shows the not-found page. |

`MovieProvider` is mounted around the shared application layout, not around the whole router. It reads auth state and starts catalog loading only after authentication. Keeping it at the layout level preserves movie-list state when navigating between dashboard and details.

## 2. Browser, API, and deployment boundaries

```mermaid
flowchart LR
    subgraph Client["Browser application"]
        Pages["Pages and components"]
        Contexts["AuthContext and MovieContext"]
        Services["authService and movieService"]
        Axios["tmdbClient<br/>Axios base URL: /api/tmdb<br/>15 second timeout"]
        Storage[("localStorage<br/>theme, validated session,<br/>pending redirect")]
        Images["TMDB image CDN"]
        Video["youtube-nocookie iframe"]
        Pages --> Contexts
        Pages -->|"detail hook uses movie service"| Services
        Contexts --> Services
        Services --> Axios
        Contexts <-->|"read/write state"| Storage
        Pages -->|"poster, backdrop, avatar URLs"| Images
        Pages -->|"movie trailer embed"| Video
    end

    Axios -->|"same-origin /api/tmdb/*"| Environment{"Runtime"}

    subgraph Development["Development: Vite"]
        Vite["Vite dev server<br/>vite.config.ts"]
        DevProxy["Proxy /api/tmdb/* to TMDB origin<br/>rewrite prefix to /3/*<br/>inject Bearer TMDB_TOKEN"]
        Vite --> DevProxy
    end

    subgraph Production["Production: Vercel"]
        Static["Static SPA from dist/"]
        Rewrite["vercel.json<br/>unmatched non-API/non-asset paths → /index.html"]
        Functions["Explicit endpoint functions<br/>api/tmdb/**"]
        SharedProxy["server/tmdbProxy.js<br/>method + resource validation<br/>query filtering + timeout + no-store"]
        Static --> Rewrite
        Functions --> SharedProxy
    end

    Environment -->|"pnpm dev: /api/tmdb/*"| Vite
    Environment -->|"pnpm dev: serve app"| Vite
    Environment -->|"production: /api/tmdb/*"| Functions
    Environment -->|"production: serve app"| Static
    Vite -->|"serves the SPA"| Pages
    Static -->|"serves the SPA"| Pages
    DevProxy -->|"HTTPS + server-side bearer token"| TMDB["TMDB API v3"]
    SharedProxy -->|"HTTPS + server-side bearer token"| TMDB
    TMDB -->|"JSON response"| DevProxy
    TMDB -->|"JSON response"| SharedProxy

    classDef boundary fill:#fff3cd,stroke:#9a6700,color:#222
    class Environment boundary
```

### Explicit serverless endpoint map

Each Vercel route declares its allowed HTTP method and TMDB resource, then delegates to `tmdbRoute` in `server/tmdbProxy.js`.

| Browser-facing path | Method | Forwarded TMDB resource |
| --- | --- | --- |
| `/api/tmdb/trending/movie/week` | `GET` | `/3/trending/movie/week` |
| `/api/tmdb/search/movie` | `GET` | `/3/search/movie` |
| `/api/tmdb/movie/:id` | `GET` | `/3/movie/:id` |
| `/api/tmdb/authentication/token/new` | `GET` | `/3/authentication/token/new` |
| `/api/tmdb/authentication/session/new` | `POST` | `/3/authentication/session/new` |
| `/api/tmdb/authentication/session` | `DELETE` | `/3/authentication/session` |
| `/api/tmdb/account` | `GET` | `/3/account` |

The shared proxy accepts only the resource declared by each function, validates its path, rejects query parameters named `api_key` and `api_token`, and supplies its own `Authorization: Bearer ...` header. It forwards permitted query parameters and POST JSON bodies. Upstream requests time out after 10 seconds; proxy responses use `Cache-Control: no-store`. The browser never supplies the API token.

In development, Vite provides the equivalent same-origin `/api/tmdb` path: it strips that prefix, adds `/3`, and injects `TMDB_TOKEN`. The API origin defaults to `https://api.themoviedb.org` and can be overridden with `VITE_TMDB_API_ORIGIN`. Production routes are explicit per-endpoint functions; the Vercel SPA rewrite excludes both `/api/` and `/assets/`.

### External browser resources

- Movie posters, backdrops, and avatars are built by `src/utils/imageUrl.ts` and loaded directly from the configured TMDB image CDN (default `https://image.tmdb.org/t/p`). A missing poster uses `placehold.co`.
- Trailer embeds use `https://www.youtube-nocookie.com`.
- The Content Security Policy in `vercel.json` restricts connections to the app origin, permits the image hosts and trailer frame, and keeps scripts same-origin. TMDB API traffic therefore goes through `/api/tmdb`, not directly from the browser to TMDB.

## 3. Sign-in lifecycle

```mermaid
sequenceDiagram
    actor User
    participant Login as LoginPage
    participant Auth as AuthProvider / authService
    participant API as Same-origin /api/tmdb
    participant TMDB as TMDB
    participant Callback as AuthCallbackPage
    participant Store as localStorage

    Note over Auth,Store: On app start, a stored session is schema-checked and revalidated with GET /account?session_id=...
    User->>Login: Select "Sign in with TMDB"
    Login->>Store: Save requested return path, if any
    Login->>Auth: beginLogin()
    Auth->>API: GET /authentication/token/new
    API->>TMDB: GET /3/authentication/token/new + server token
    TMDB-->>Auth: Short-lived request_token
    Auth-->>User: Full-page redirect to themoviedb.org approval
    User->>TMDB: Approve or decline access
    TMDB-->>Callback: Redirect to /auth/callback?request_token=...&approved=...

    alt Approved with request token
        Callback->>Auth: completeLogin(request_token)
        Auth->>API: POST /authentication/session/new { request_token }
        API->>TMDB: POST /3/authentication/session/new
        TMDB-->>Auth: session_id
        Auth->>API: GET /account?session_id=...
        API->>TMDB: GET /3/account?session_id=...
        TMDB-->>Auth: Account profile
        Auth->>Store: Persist validated session fields
        Auth-->>Callback: Login succeeded
        Callback->>Store: Read and remove pending return path
        Callback-->>User: Navigate to requested page or /dashboard
    else Denied, malformed callback, or failed exchange
        Callback-->>User: Explain failure and offer sign-in/dashboard navigation
    end

    User->>Auth: Sign out
    Auth->>Store: Clear local account/session first
    Auth->>API: DELETE /authentication/session?session_id=...
    API->>TMDB: DELETE /3/authentication/session
```

The TMDB password is never collected by this app. The API read token (`TMDB_TOKEN`) and the user's session ID have different roles: the proxy keeps the read token server-side, while the browser stores the user session ID in localStorage so it can revalidate the account and make session-scoped calls. Stored session data is treated as untrusted and checked before use. Sign-out clears local state even if remote session revocation fails.

## 4. Catalog and detail data flow

```mermaid
flowchart TB
    Input["SearchBar input"] --> Query["MovieContext query"]
    Query --> Debounce["useDebounce: 400 ms"]
    Debounce --> Trim["Trim query"]
    Trim --> Gate{"At least 2 characters?"}
    Gate -->|"No"| Trending["getTrending(page)"]
    Gate -->|"Yes"| Search["searchMovies(query, page)"]

    Auth["AuthContext status"] --> AuthGate{"Authenticated?"}
    AuthGate -->|"No"| NoFetch["Do not start catalog request"]
    AuthGate -->|"Yes"| Gate

    Trending --> Service["movieService"]
    Search --> Service
    Service --> Normalize["Normalize paged envelope<br/>items, page, totalPages, hasMore"]
    Normalize --> Client["tmdbClient"]
    Client --> Proxy["/api/tmdb/..."]
    Proxy --> Results["MovieContext result state"]
    Results --> Fresh["Show only results for active query"]
    Fresh --> Dashboard["DashboardPage"]
    Dashboard --> Grid["MovieGrid / MovieCard"]
    Dashboard --> More["Load more / retry / empty state"]
    More -->|"next page"| Service
    Grid -->|"select card"| DetailPage["/dashboard/:id"]
    DetailPage --> Parse["Validate numeric positive ID"]
    Parse --> Hook["useMovieDetails(id)<br/>abort previous request; ignore stale response"]
    Hook --> DetailsService["getMovieDetails(id)<br/>append_to_response=credits,videos"]
    DetailsService --> Client
    Hook --> DetailUI["Details, cast, rating, trailer,<br/>overview, skeleton/error UI"]
```

The provider debounces search input, treats queries shorter than two characters as trending, aborts the previous request, and ignores stale responses. Appending pages deduplicates movies by TMDB ID while preserving order. It applies a 10-page ceiling to pagination. The details hook fetches by URL ID independently of catalog state, so a direct link or hard refresh does not need a previously loaded movie list.

## 5. Code responsibility map

| Area | Responsibility |
| --- | --- |
| `src/main.tsx` | React entry point and top-level Theme → Auth → Router provider nesting. |
| `src/routes/` | Route definitions and authentication gate. |
| `src/pages/` | Route-level screens and their orchestration. |
| `src/layouts/` and `src/components/layout/` | Shared app shell, navigation, and page framing. |
| `src/context/` | Theme, auth, and catalog state providers plus their typed context hooks. |
| `src/api/` | Axios client, catalog service, and TMDB authentication service. |
| `src/hooks/` | Search debounce and direct movie-details request lifecycle. |
| `src/types/` | TMDB/auth response models and normalized pagination type. |
| `src/utils/` | Error messages, image URLs, formatting, and browser storage. |
| `api/tmdb/` | Explicit Vercel serverless functions for supported TMDB endpoints. |
| `server/tmdbProxy.js` | Shared validation, authentication injection, forwarding, timeout, and response behavior. |
| `vite.config.ts` | Local dev server, optional local HTTPS, dev API proxy, and production token guard. |
| `vercel.json` | Build output, SPA fallback, and response security headers. |
| `public/theme-init.js` | Reads the saved theme before React starts to avoid a first-paint theme flash. |
| `src/theme/theme.ts` and `src/index.css` | MUI light/dark design tokens and global CSS baseline rules. |

## 6. Current scope and known boundaries

- Implemented: TMDB redirect authentication, session restoration/revocation, protected routes, trending/search pagination, direct-linked movie details, cast and trailer display, and light/dark theme.
- Not implemented: account-backed favorites. `/favorites` is currently a placeholder, `FavoriteButton` is intentionally disabled, and the favorites storage key is reserved but unused.
- The production application is a Vite-built SPA (`dist/`) plus the explicit Vercel functions under `api/tmdb/`; there is no separate application database or custom persistent backend.
- `TMDB_TOKEN` is configured server-side in both development and deployment. `VITE_TMDB_IMAGE_BASE` and `VITE_TMDB_API_ORIGIN` are public Vite configuration values, not credentials.
