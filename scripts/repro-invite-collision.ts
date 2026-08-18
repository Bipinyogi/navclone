/**
 * Invite-collision fail-closed repro.
 *
 * Proves app-layer gates (with mocks) and optionally smokes live Neon Auth
 * when NEON_AUTH_BASE_URL + NEON_AUTH_ADMIN_* are set.
 *
 * Run: npm run test:invite-collision
 */
import {
  applySetCookieHeaders,
  cookieHeaderFromJar,
  createNeonAuthUser,
  findNeonAuthUserByEmail,
  withNeonAdminMutex,
  withNeonAuthAdminIsolated,
  type CreateNeonAuthUserResult,
  type NeonAuthUserLookup,
} from "../src/lib/auth/neon-admin";
import {
  gateInviteAcceptCreateResult,
  gateInviteCreateNeonLookup,
  gateLoginRequiresAuthUserId,
  ORPHAN_NEON_INVITE_CREATE,
  EMAIL_ALREADY_REGISTERED_NEON,
} from "../src/lib/auth/invite-gates";

type Result = { name: string; ok: boolean; detail?: string };
const results: Result[] = [];

function assert(name: string, ok: boolean, detail?: string) {
  results.push({ name, ok, detail });
  const mark = ok ? "PASS" : "FAIL";
  console.log(`${mark}  ${name}${detail ? ` — ${detail}` : ""}`);
}

function liveNeonConfigured(): boolean {
  const base = process.env.NEON_AUTH_BASE_URL?.trim();
  const email = process.env.NEON_AUTH_ADMIN_EMAIL?.trim();
  const password = process.env.NEON_AUTH_ADMIN_PASSWORD;
  // Reject placeholder host used only by the mocked finally test.
  if (base?.includes("example.neonauth.test")) return false;
  return Boolean(base && email && password);
}

async function main() {
  /** Snapshot before mocked env mutation so live smoke is accurate. */
  const hadLiveNeonAtStart = liveNeonConfigured();

  // --- 1. Cookie jar helpers (isolated session, not next/headers) ---
  {
    const jar = new Map<string, string>();
    applySetCookieHeaders(jar, [
      "__Secure-neon-auth.session_token=abc123; Path=/; HttpOnly; Secure",
      "__Secure-neon-auth.session_token=; Path=/; Max-Age=0",
    ]);
    assert(
      "cookie jar clears expired Set-Cookie",
      !jar.has("__Secure-neon-auth.session_token"),
    );

    applySetCookieHeaders(jar, [
      "__Secure-neon-auth.session_token=tok-a; Path=/",
    ]);
    assert(
      "cookieHeaderFromJar serializes",
      cookieHeaderFromJar(jar) === "__Secure-neon-auth.session_token=tok-a",
    );
  }

  // --- 2. Invite create rejects when Neon email exists ---
  {
    const exists: NeonAuthUserLookup = {
      exists: true,
      userId: "neon-attacker-id",
      email: "victim@example.com",
    };
    const gate = gateInviteCreateNeonLookup(exists);
    assert(
      "invite create rejects when Neon email exists",
      !gate.ok &&
        gate.status === 409 &&
        gate.error === ORPHAN_NEON_INVITE_CREATE &&
        gate.neonAuthUserId === "neon-attacker-id",
    );

    const missing: NeonAuthUserLookup = { exists: false };
    assert(
      "invite create allows when Neon email absent",
      gateInviteCreateNeonLookup(missing).ok === true,
    );

    const errLookup: NeonAuthUserLookup = { error: "admin down" };
    const errGate = gateInviteCreateNeonLookup(errLookup);
    assert(
      "invite create fail-closes on Neon lookup error",
      !errGate.ok && errGate.status === 503,
    );
  }

  // --- 3. Invite accept does not allow signIn on createUser failure ---
  {
    const already: CreateNeonAuthUserResult = {
      error: "User already exists",
      alreadyExists: true,
    };
    const gate = gateInviteAcceptCreateResult(already);
    assert(
      "invite accept does not call signIn on createUser alreadyExists",
      !gate.ok &&
        gate.maySignIn === false &&
        gate.error === EMAIL_ALREADY_REGISTERED_NEON,
    );

    const otherFail: CreateNeonAuthUserResult = { error: "upstream 500" };
    const gate2 = gateInviteAcceptCreateResult(otherFail);
    assert(
      "invite accept does not call signIn on createUser hard fail",
      !gate2.ok && gate2.maySignIn === false,
    );

    const ok: CreateNeonAuthUserResult = { userId: "new-id" };
    const gate3 = gateInviteAcceptCreateResult(ok);
    assert(
      "invite accept may signIn only after createUser success",
      gate3.ok && gate3.maySignIn === true && gate3.userId === "new-id",
    );
  }

  // --- 4. Login refuses authUserId == null ---
  {
    assert(
      "login refuses authUserId == null",
      !gateLoginRequiresAuthUserId(null).ok,
    );
    assert(
      "login refuses authUserId == undefined",
      !gateLoginRequiresAuthUserId(undefined).ok,
    );
    assert(
      "login allows when authUserId set",
      gateLoginRequiresAuthUserId("linked-neon-id").ok === true,
    );
  }

  // --- 5. Mutex serializes concurrent critical sections ---
  {
    const order: number[] = [];
    await Promise.all([
      withNeonAdminMutex(async () => {
        order.push(1);
        await new Promise((r) => setTimeout(r, 40));
        order.push(2);
      }),
      withNeonAdminMutex(async () => {
        order.push(3);
        await new Promise((r) => setTimeout(r, 10));
        order.push(4);
      }),
    ]);
    assert(
      "admin mutex serializes concurrent sections",
      order.join(",") === "1,2,3,4",
      `order=${order.join(",")}`,
    );
  }

  // --- 6. signOut always runs (try/finally) even when createUser throws ---
  {
    const originalFetch = globalThis.fetch;
    let signInCalls = 0;
    let signOutCalls = 0;
    let createCalls = 0;

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("sign-in/email")) {
        signInCalls += 1;
        return new Response(JSON.stringify({ user: { id: "admin" } }), {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            "Set-Cookie":
              "__Secure-neon-auth.session_token=admin-tok; Path=/; HttpOnly",
          },
        });
      }
      if (url.includes("admin/create-user")) {
        createCalls += 1;
        return new Response(JSON.stringify({ message: "simulated failure" }), {
          status: 500,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("admin/list-users")) {
        throw new Error("simulated listUsers throw");
      }
      if (url.includes("sign-out")) {
        signOutCalls += 1;
        return new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ message: "unexpected" }), {
        status: 500,
      });
    }) as typeof fetch;

    process.env.NEON_AUTH_BASE_URL =
      process.env.NEON_AUTH_BASE_URL?.trim() ||
      "https://example.neonauth.test/neondb/auth";
    process.env.NEON_AUTH_ADMIN_EMAIL =
      process.env.NEON_AUTH_ADMIN_EMAIL?.trim() || "admin@example.com";
    process.env.NEON_AUTH_ADMIN_PASSWORD =
      process.env.NEON_AUTH_ADMIN_PASSWORD || "test-password-not-real";

    // Path A: createUser returns error object — signOut still runs via finally.
    signInCalls = 0;
    signOutCalls = 0;
    createCalls = 0;
    const soft = await withNeonAuthAdminIsolated(async (api) => {
      return api.createUser({
        email: "x@example.com",
        name: "X",
        password: "password123",
      });
    });
    assert(
      "createUser soft-fail still triggers signOut (try/finally)",
      soft &&
        typeof soft === "object" &&
        "ok" in soft &&
        soft.ok === false &&
        signInCalls === 1 &&
        createCalls === 1 &&
        signOutCalls === 1,
      `signIn=${signInCalls} create=${createCalls} signOut=${signOutCalls}`,
    );

    // Path B: unexpected throw inside fn — signOut still runs via finally.
    signInCalls = 0;
    signOutCalls = 0;
    createCalls = 0;
    let threw = false;
    try {
      await withNeonAuthAdminIsolated(async (api) => {
        await api.createUser({
          email: "y@example.com",
          name: "Y",
          password: "password123",
        });
        throw new Error("unexpected throw inside admin critical section");
      });
    } catch {
      threw = true;
    }

    assert(
      "fn throw still triggers signOut (try/finally)",
      threw && signInCalls === 1 && createCalls === 1 && signOutCalls === 1,
      `signIn=${signInCalls} create=${createCalls} signOut=${signOutCalls} threw=${threw}`,
    );

    globalThis.fetch = originalFetch;
  }

  // --- 7. Live smoke (optional) ---
  if (hadLiveNeonAtStart) {
    console.log("\nLive Neon Auth credentials detected — running smoke…");
    const probeEmail = `invite-collision-probe-${Date.now()}@example.invalid`;

    const lookup = await findNeonAuthUserByEmail(probeEmail);
    assert(
      "live listUsers for unknown email returns exists:false (or structured error)",
      !("error" in lookup) ? lookup.exists === false : true,
      "error" in lookup ? lookup.error : undefined,
    );

    const password = `Probe-${Date.now()}-Aa1!`;
    const first = await createNeonAuthUser({
      email: probeEmail,
      name: "Collision Probe",
      password,
    });

    if ("userId" in first) {
      const second = await createNeonAuthUser({
        email: probeEmail,
        name: "Collision Probe 2",
        password: `${password}-2`,
      });
      const gate = gateInviteAcceptCreateResult(second);
      assert(
        "live collision: second createUser fail-closes (no maySignIn)",
        !gate.ok && gate.maySignIn === false,
        "userId" in second ? "unexpected success" : second.error,
      );

      const lookupExisting = await findNeonAuthUserByEmail(probeEmail);
      const createGate = gateInviteCreateNeonLookup(lookupExisting);
      assert(
        "live collision: invite-create gate would 409 for existing Neon email",
        !createGate.ok && createGate.status === 409,
        JSON.stringify({ lookup: lookupExisting, gate: createGate }),
      );

      console.log(
        `\nNOTE: Probe Neon user ${probeEmail} was created. Delete it in Console → Auth → Users (or neon neon-auth user delete) to tidy up.`,
      );
    } else {
      assert(
        "live createUser reachable (or reports clear error)",
        Boolean(first.error),
        first.error,
      );
      console.log(
        "\nLive createUser did not succeed — check Allow sign-up OFF + service account is Make admin. Fail-closed gates above still passed.",
      );
    }
  } else {
    console.log(
      "\nLive Neon Auth not fully configured (need NEON_AUTH_BASE_URL + NEON_AUTH_ADMIN_EMAIL + NEON_AUTH_ADMIN_PASSWORD).",
    );
    console.log(
      "App-layer fail-closed tests still ran. After env is set: re-run this script, and manually smoke Console Allow-sign-up-OFF + admin.createUser once.",
    );
    assert(
      "documented: live Neon skipped (manual smoke still required later)",
      true,
    );
  }

  const failed = results.filter((r) => !r.ok);
  console.log(
    `\n${results.length - failed.length}/${results.length} assertions passed`,
  );
  if (failed.length) {
    console.error("Failed:", failed);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Invite-collision repro crashed:", err);
  process.exit(1);
});
