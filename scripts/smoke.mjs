// Smoke test: proves the built app, the Cloudflare adapter and the Supabase auth flow still work together.
// Zero dependencies on purpose. Run against a live server: BASE_URL=http://localhost:4321 node scripts/smoke.mjs
// It runs two users, A and B, in separate sessions (one cookie jar each) that are signed in at the same time,
// and checks that neither sees the other's data.
// By default both are fresh sign-ups (smoke-<ts>-a|b@example.com), which needs email confirmation disabled.
// To sign in with existing accounts instead (production-safe), set all four variables: SMOKE_EMAIL and
// SMOKE_PASSWORD for user A, SMOKE_EMAIL_B and SMOKE_PASSWORD_B for user B. If only some are set, it exits 1
// before sending any request, so the isolation steps can't be skipped silently.
// A step's `location` must equal the Location header exactly; `locationPrefix` only has to start it.

const BASE_URL = process.env.BASE_URL ?? "http://localhost:4321";
const CREDENTIAL_VARS = ["SMOKE_EMAIL", "SMOKE_PASSWORD", "SMOKE_EMAIL_B", "SMOKE_PASSWORD_B"];
const missingVars = CREDENTIAL_VARS.filter((name) => !process.env[name]);
const existingAccount = missingVars.length === 0;
if (!existingAccount && missingVars.length < CREDENTIAL_VARS.length) {
  console.error(`Existing-account mode needs all of ${CREDENTIAL_VARS.join(", ")}. Missing: ${missingVars.join(", ")}`);
  process.exit(1);
}

// Each session owns its cookie jar, so A and B stay signed in side by side.
function createSession(email, password) {
  const jar = new Map();

  function cookieHeader() {
    return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  function storeCookies(response) {
    for (const raw of response.headers.getSetCookie()) {
      const [pair, ...attrs] = raw.split(";");
      const [name, ...rest] = pair.split("=");
      const expired = attrs.some((a) => /max-age=0/i.test(a.trim()));
      if (expired) jar.delete(name.trim());
      else jar.set(name.trim(), rest.join("="));
    }
  }

  async function request(path, { method = "GET", form } = {}) {
    const response = await fetch(BASE_URL + path, {
      method,
      redirect: "manual",
      signal: AbortSignal.timeout(30_000),
      headers: {
        Cookie: cookieHeader(),
        Origin: BASE_URL,
        ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      },
      body: form ? new URLSearchParams(form).toString() : undefined,
    });
    storeCookies(response);
    return {
      status: response.status,
      location: response.headers.get("location") ?? "",
      body: await response.text(),
    };
  }

  return { email, password, request };
}

const runId = Date.now();
const signupPassword = "Smoke-Test-Passw0rd!";
const A = existingAccount
  ? createSession(process.env.SMOKE_EMAIL, process.env.SMOKE_PASSWORD)
  : createSession(`smoke-${runId}-a@example.com`, signupPassword);
const B = existingAccount
  ? createSession(process.env.SMOKE_EMAIL_B, process.env.SMOKE_PASSWORD_B)
  : createSession(`smoke-${runId}-b@example.com`, signupPassword);

// A value shows up as written in markup (`lang="pl"`) and HTML-escaped in rendered text, and Supabase may lowercase
// emails, so match either form case-insensitively. bodyExcludes therefore rejects both forms.
const HTML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" };
function bodyMentions(body, text) {
  const escaped = text.replace(/[&<>'"]/g, (c) => HTML_ESCAPES[c]);
  const haystack = body.toLowerCase();
  return [text, escaped].some((form) => haystack.includes(form.toLowerCase()));
}

// Signs the user in (signing up first in signup mode) and leaves the session signed in. `wrongPassword.next`, if
// given, rides along on the rejected attempt and `wrongPassword.location` is the error redirect that keeps it.
function signInSteps(label, user, wrongPassword = {}) {
  const { next, location = "/auth/signin?error=invalid_credentials" } = wrongPassword;
  return [
    ...(existingAccount
      ? []
      : [
          [
            `${label}: signup creates account`,
            () =>
              user.request("/api/auth/signup", {
                method: "POST",
                form: { email: user.email, password: user.password },
              }),
            { status: 302, location: "/auth/confirm-email?signed_up=1" },
          ],
        ]),
    [
      `${label}: signin rejects wrong password${next === undefined ? "" : " and keeps next"}`,
      () =>
        user.request("/api/auth/signin", {
          method: "POST",
          form: { email: user.email, password: "wrong", ...(next === undefined ? {} : { next }) },
        }),
      { status: 302, location },
    ],
    [
      `${label}: signin accepts correct password`,
      () => user.request("/api/auth/signin", { method: "POST", form: { email: user.email, password: user.password } }),
      { status: 302, location: "/dashboard" },
    ],
    [
      `${label}: dashboard renders for signed-in user`,
      () => user.request("/dashboard"),
      { status: 200, bodyIncludes: [user.email] },
    ],
  ];
}

function signOutSteps(label, user) {
  return [
    [
      `${label}: signout clears session`,
      () => user.request("/api/auth/signout", { method: "POST" }),
      { status: 302, location: "/auth/signin" },
    ],
    [
      `${label}: dashboard redirects after signout`,
      () => user.request("/dashboard"),
      { status: 302, location: "/auth/signin?next=%2Fdashboard" },
    ],
  ];
}

// Sign-in returns to the page the user asked for, but only to a same-site path (src/lib/redirect.ts).
const requestedPage = `/dashboard?set=${runId}`;
// Each would leave the site if followed as written; a browser reads `\` as `/` and drops tabs.
const UNSAFE_NEXT = [
  "//evil.example",
  "https://evil.example",
  "/\\evil.example",
  "/\t/evil.example",
  "/.//evil.example",
  "/%2e//evil.example",
  "/x/..//evil.example",
  "",
];

// Never a real token, so confirming it must fail.
const bogusTokenHash = `smoke-${runId}-bogus`;

// The last two steps rely on the sign-ins before them. The helper's non-string case is the sign-in without
// `next` in signInSteps (the form field is then null).
function returnToRequestedPageSteps(label, user) {
  const signInWithNext = (next) => () =>
    user.request("/api/auth/signin", { method: "POST", form: { email: user.email, password: user.password, next } });
  return [
    [
      `${label}: signin returns to the requested page`,
      signInWithNext(requestedPage),
      { status: 302, location: requestedPage },
    ],
    ...UNSAFE_NEXT.map((next) => [
      `${label}: signin ignores unsafe next ${JSON.stringify(next)}`,
      signInWithNext(next),
      { status: 302, location: "/dashboard" },
    ]),
    [
      `${label}: signin page sends a signed-in user to next`,
      () => user.request(`/auth/signin?next=%2Fdashboard%3Fset%3D${runId}`),
      { status: 302, location: requestedPage },
    ],
    [
      `${label}: signup page sends a signed-in user to the dashboard`,
      () => user.request("/auth/signup"),
      { status: 302, location: "/dashboard" },
    ],
  ];
}

const steps = [
  ["home redirects to dashboard", () => A.request("/"), { status: 302, location: "/dashboard" }],
  [
    "dashboard redirects anonymous user",
    () => A.request("/dashboard"),
    { status: 302, location: "/auth/signin?next=%2Fdashboard" },
  ],
  [
    "dashboard redirect keeps the requested query",
    () => A.request(requestedPage),
    { status: 302, location: `/auth/signin?next=%2Fdashboard%3Fset%3D${runId}` },
  ],
  [
    "import redirects anonymous user",
    () => A.request("/import"),
    { status: 302, location: "/auth/signin?next=%2Fimport" },
  ],
  [
    "signin page is in Polish",
    () => A.request("/auth/signin"),
    { status: 200, bodyIncludes: ['lang="pl"', "Zaloguj się"] },
  ],
  // Pages show a fixed message per error code and never echo the `error` parameter.
  [
    "signin page shows a fixed message for an unknown error code",
    () => A.request(`/auth/signin?error=smoke-${runId}-injected`),
    { status: 200, bodyIncludes: ["Coś poszło nie tak"], bodyExcludes: [`smoke-${runId}-injected`] },
  ],
  // Malformed input is rejected by zod before any Supabase call, so these steps spend no auth rate-limit budget.
  [
    "signin rejects malformed input",
    () => A.request("/api/auth/signin", { method: "POST", form: { email: "not-an-email", password: "x" } }),
    { status: 302, location: "/auth/signin?error=invalid_input" },
  ],
  [
    "signup rejects a too-short password",
    () =>
      A.request("/api/auth/signup", {
        method: "POST",
        form: { email: `smoke-${runId}-short@example.com`, password: "12345" },
      }),
    { status: 302, location: "/auth/signup?error=invalid_input" },
  ],
  [
    "resend rejects malformed input",
    () => A.request("/api/auth/resend", { method: "POST", form: { email: "not-an-email" } }),
    { status: 302, location: "/auth/confirm-email?error=invalid_input" },
  ],
  // Supabase answers 200 for an address with no account before any mail or email-limit check, so this reaches the
  // real resend call in both modes without sending mail.
  [
    "resend accepts an unknown address",
    () => A.request("/api/auth/resend", { method: "POST", form: { email: `smoke-${runId}-nobody@example.com` } }),
    { status: 302, location: "/auth/confirm-email?resent=1" },
  ],
  // The email link only renders a form; the token is spent by the POST (one Supabase verifyOtp, no sign-in), so
  // these steps send no mail and work in both modes.
  [
    "confirm page renders a form for the token",
    () => A.request(`/auth/confirm?token_hash=${bogusTokenHash}&type=email`),
    { status: 200, bodyIncludes: ['action="/api/auth/confirm"', bogusTokenHash] },
  ],
  [
    "confirm rejects an unknown token",
    () => A.request("/api/auth/confirm", { method: "POST", form: { token_hash: bogusTokenHash, type: "email" } }),
    { status: 302, location: "/auth/confirm-email?error=link_invalid" },
  ],
  [
    "confirm page without a token redirects to resend",
    () => A.request("/auth/confirm"),
    { status: 302, location: "/auth/confirm-email?error=link_invalid" },
  ],
  [
    "confirm-email page has the resend form",
    () => A.request("/auth/confirm-email"),
    { status: 200, bodyIncludes: ['action="/api/auth/resend"'] },
  ],
  // The first text is the production sign-up copy, the second the development one.
  [
    "confirm-email page claims no sign-up or sent link on a plain visit",
    () => A.request("/auth/confirm-email"),
    { status: 200, bodyExcludes: ["Wysłaliśmy link", "Konto utworzone"] },
  ],
  ...signInSteps("A", A, {
    next: requestedPage,
    location: `/auth/signin?error=invalid_credentials&next=%2Fdashboard%3Fset%3D${runId}`,
  }),
  ...returnToRequestedPageSteps("A", A),
  // Only the page: the import itself runs in the browser and is covered by unit tests (src/lib/import/).
  [
    "A: import page renders for signed-in user",
    () => A.request("/import"),
    { status: 200, bodyIncludes: ["Import wyciągu z banku"] },
  ],
  ...signInSteps("B", B),

  // ---- Cross-user isolation steps ----
  // A and B are both signed in here. Slices append their data assertions to this block, before the end marker:
  // A creates data, then B must not see it (bodyExcludes) or change it (status), and A must still see it.
  // Match on values unique to the run (e.g. include runId) so leftovers from earlier runs can't hide a leak.
  // The CSV import (S-02) stores nothing, so it has no steps here; S-03 saves the first sets and adds them.
  [
    "A: dashboard shows A's email, not B's",
    () => A.request("/dashboard"),
    { status: 200, bodyIncludes: [A.email], bodyExcludes: [B.email] },
  ],
  [
    "B: dashboard shows B's email, not A's",
    () => B.request("/dashboard"),
    { status: 200, bodyIncludes: [B.email], bodyExcludes: [A.email] },
  ],
  [
    "A: dashboard still shows only A's email after B signed in",
    () => A.request("/dashboard"),
    { status: 200, bodyIncludes: [A.email], bodyExcludes: [B.email] },
  ],
  // ---- End of cross-user isolation steps ----

  ...signOutSteps("A", A),
  ...signOutSteps("B", B),
];

let failed = 0;
for (const [name, run, expected] of steps) {
  const actual = await run();
  const missing = (expected.bodyIncludes ?? []).filter((text) => !bodyMentions(actual.body, text));
  const leaked = (expected.bodyExcludes ?? []).filter((text) => bodyMentions(actual.body, text));
  const ok =
    actual.status === expected.status &&
    (expected.location === undefined || actual.location === expected.location) &&
    (expected.locationPrefix === undefined || actual.location.startsWith(expected.locationPrefix)) &&
    missing.length === 0 &&
    leaked.length === 0;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  -> ${actual.status} ${actual.location}`);
  if (!ok) {
    failed++;
    const expectedLocation = expected.location ?? (expected.locationPrefix ? `${expected.locationPrefix}...` : "");
    console.log(`      expected ${expected.status} ${expectedLocation}`);
    if (missing.length) console.log(`      body is missing: ${missing.join(", ")}`);
    if (leaked.length) console.log(`      body must not contain: ${leaked.join(", ")}`);
  }
}

console.log(failed ? `\n${failed} step(s) failed` : "\nAll smoke steps passed");
process.exit(failed ? 1 : 0);
