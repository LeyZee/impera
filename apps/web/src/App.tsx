import type { FirstSteps, Me, UnkeptBackupCodes } from '@impera/contracts';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState, type JSX } from 'react';

import { FirstWelcome, askedAddress, welcomeRoleOf } from './auth/FirstWelcome';
import { ForgottenPasswordPage, PASSWORD_CHANGED_NOTICE } from './auth/ForgottenPasswordPage';
import { NewPasswordPage } from './auth/NewPasswordPage';
import { PublicBrand } from './auth/PublicBrand';
import { BackupCodes, SecondFactorPage } from './auth/SecondFactorPage';
import { SignInPage } from './auth/SignInPage';
import { Unreachable } from './auth/Unreachable';
import { WelcomePage } from './auth/WelcomePage';
import { linkPageOf } from './auth/api';
import { forgetChosenPassword } from './auth/chosen-password';
import { markCodesUnconfirmed } from './auth/codes-pending';
import { markFirstStep, readSession, SessionServerError, signOut, unkeptBackupCodes } from './auth/session';
import { watchSessionEnd } from './auth/session-end';
import { leaveWelcomeFor } from './auth/welcome-leave';
import { forgetRecents } from './goto/recents';
import { listenForErrors } from './lib/error-reports';
import { createQueryClient } from './lib/query-client';
import { claimDevice, endSessionOnDevice, forgetDevice } from './pwa/device';
import { keepSession, keptSession } from './pwa/keptSession';
import { listenForNotificationOpens } from './pwa/notificationOpen';
import { isOnline } from './pwa/online';
import { refreshPushSubscription, turnOffPush } from './pwa/push';
import { keepAppFiles } from './pwa/serviceWorker';
import { createAppRouter, type RouterContext } from './router';
import { railOf } from './shell/nav';
import { reloadAt } from './view-as/ViewAsBanner';
import { leaveView } from './view-as/api';
import { installReadOnlyGuard } from './view-as/read-only';

/** An account with no first step left, and the one whose session was kept offline. */
const NOTHING_LEFT: FirstSteps = { codesKept: true, welcomed: true };

type Session =
  | { status: 'loading' }
  /** `attempt` counts the failed reads in a row, so the next one waits a little longer. */
  | { status: 'unreachable'; attempt: number; answered: boolean }
  | { status: 'signed_out' }
  /** Signed in with the password, the code not active yet: the activation is the only screen (ADR 0046). */
  | { status: 'second_factor_required' }
  | { status: 'signed_in'; user: Me; firstSteps: FirstSteps }
  /** No network, and the creator's session kept on this device: her app opens on what it kept (CREA-04). */
  | { status: 'offline'; user: Me; attempt: number };

/**
 * When the app asks again while the server does not answer: quickly at first (a local server still starting), then
 * every 30 s, as the Dashboard does.
 */
const RETRY_MS = [3_000, 10_000, 30_000] as const;

/**
 * Route guard: nothing of the dashboard renders without a session (P0-07a). Only a 401 means « no session »: a server
 * that does not answer says so, and is asked again, instead of sending a signed-in user to the sign-in form.
 */
export function App(): JSX.Element {
  const [session, setSession] = useState<Session>({ status: 'loading' });
  // An invitation link (EQ-10) opens its own page before any session is read, signed in or not: using it opens the
  // member's session in place of the one before.
  const [linkPage, setLinkPage] = useState(() => linkPageOf(window.location.pathname));
  // A sign-out the server did not make: the session stays open, and the page says so instead of doing nothing.
  const [signOutFailed, setSignOutFailed] = useState(false);
  // The session ended while the app was open (closed elsewhere, idle too long or 7 days old): the sign-in page says so.
  const [hasEnded, setHasEnded] = useState(false);
  // A new password just chosen from the « mot de passe oublié » link: the sign-in page says so (SEC-05 lot 3).
  // Holds the account's address, so the sign-in page has it filled in.
  const [passwordChanged, setPasswordChanged] = useState<string | null>(null);
  const isRechecking = useRef(false);
  // A sign-out she asked for: a screen's 401 in flight meanwhile is not a session that ended (relecture #538).
  const isLeaving = useRef(false);
  // The session reads a member's screen (« Voir comme », EQ-19): entering and leaving a view reload the page.
  const isViewing = useRef(false);

  const refresh = useCallback(() => {
    readSession().then(
      (current) => {
        // No session any more: the device forgets what it kept. Signed out here, everything; revoked or expired elsewhere,
        // everything but the work not sent yet, kept for the same account (grande recette 04/12).
        if (current.kind === 'signed_out') void (isLeaving.current ? forgetDevice() : endSessionOnDevice());
        // Signed in: the device's subscription is told to the server again, renewed if the server's key changed.
        if (current.kind === 'signed_in') {
          const viewing = current.user.viewAs !== null;
          // A view (EQ-19): from here the page sends no write, before any screen opens. This device stays the
          // viewer's: nothing of the member is subscribed, claimed nor kept on it.
          if (current.user.viewAs !== null && !isViewing.current)
            installReadOnlyGuard(current.user.viewAs.viewId);
          isViewing.current = viewing;
          if (!viewing) {
            void refreshPushSubscription();
            claimDevice(current.user.id);
            keepSession(current.user);
            keepAppFiles();
          }
          setHasEnded(false);
          setPasswordChanged(null);
          isLeaving.current = false;
          // Signed in by now: a password kept for the code's activation has nothing left to do.
          forgetChosenPassword();
        }
        setSession(
          current.kind === 'signed_in'
            ? { status: 'signed_in', user: current.user, firstSteps: current.firstSteps }
            : { status: current.kind },
        );
      },
      (error: unknown) => {
        // It answered with an error of its own: up, but failing; said apart from a server that does not answer (EXT-12).
        const answered = error instanceof SessionServerError;
        setSession((before) => {
          const attempt =
            before.status === 'unreachable' || before.status === 'offline' ? before.attempt + 1 : 0;
          // No network: her kept session opens her app; « Le serveur ne répond pas » only with a network (CREA-04).
          const kept = isOnline() ? null : keptSession();
          if (kept !== null) return { status: 'offline', user: kept, attempt };
          // Back on the network while it was open offline: it stays open, and asks again.
          if (before.status === 'offline') return { ...before, attempt };
          return { status: 'unreachable', attempt, answered };
        });
      },
    );
  }, []);

  /**
   * A 401 on a screen, or the app shown again after a while (recette 05/11, SEC-01): the session is read again, and
   * only a server that says « no session » leads to the sign-in page. A read that fails (offline, a server down)
   * changes nothing: the screens say it their own way, and the agenda kept offline stays readable.
   */
  const recheck = useCallback(() => {
    if (isRechecking.current || isLeaving.current) return;
    isRechecking.current = true;
    readSession()
      .then(
        (current) => {
          if (current.kind === 'signed_in' || isLeaving.current) return;
          // Ended without being asked to: the report being typed and the ticks not sent wait for the same account.
          void endSessionOnDevice();
          forgetChosenPassword();
          setHasEnded(true);
          setSession({ status: current.kind });
        },
        () => undefined,
      )
      .finally(() => {
        isRechecking.current = false;
      });
  }, []);

  const leave = useCallback(() => {
    // From inside a view, the way out is the view's: back to one's own account, which signs out as usual.
    if (isViewing.current) {
      void leaveView().then((left) => {
        if (left) reloadAt('/');
        else setSignOutFailed(true);
      });
      return;
    }
    setSignOutFailed(false);
    setHasEnded(false);
    isLeaving.current = true;
    // While the session still opens the door: the server forgets this device before the account leaves it.
    turnOffPush()
      .then(signOut)
      .then(
        () => {
          // Nothing « Aller à… » kept on this device outlives the account that opened it.
          forgetRecents();
          refresh();
        },
        () => {
          // Still signed in: a 401 from now on is a session that ended again.
          isLeaving.current = false;
          setSignOutFailed(true);
        },
      );
  }, [refresh]);

  useEffect(() => {
    if (linkPage === null) refresh();
  }, [linkPage, refresh]);
  // Only while signed in: the sign-in pages expect their own 401s (a wrong password), and nothing is left to end.
  const isSignedIn = session.status === 'signed_in';
  useEffect(() => {
    if (!isSignedIn) return undefined;
    const unwatch = watchSessionEnd(recheck);
    const onShown = () => {
      if (document.visibilityState === 'visible') recheck();
    };
    document.addEventListener('visibilitychange', onShown);
    return () => {
      unwatch();
      document.removeEventListener('visibilitychange', onShown);
    };
  }, [isSignedIn, recheck]);
  useEffect(() => {
    if (session.status !== 'unreachable' && session.status !== 'offline') return undefined;
    const timer = setTimeout(refresh, RETRY_MS[Math.min(session.attempt, RETRY_MS.length - 1)]);
    // The network is back: asked at once, not at the next try.
    addEventListener('online', refresh);
    return () => {
      clearTimeout(timer);
      removeEventListener('online', refresh);
    };
  }, [session, refresh]);

  if (linkPage === 'forgotten') {
    const toSignIn = (changedFor: string | null) => {
      window.history.replaceState(null, '', '/');
      setPasswordChanged(changedFor);
      setLinkPage(null);
    };
    return (
      <ForgottenPasswordPage
        onLeave={() => {
          toSignIn(null);
        }}
        onChanged={(email) => {
          toSignIn(email);
        }}
      />
    );
  }
  if (linkPage !== null) {
    const Page = linkPage === 'invitation' ? WelcomePage : NewPasswordPage;
    return (
      <Page
        onSignedIn={(me) => {
          // The app reads the new session as after a sign-in, and opens on the member's first screen.
          window.history.replaceState(null, '', me === null ? '/' : railOf(me).home);
          setLinkPage(null);
        }}
        onLeave={() => {
          window.history.replaceState(null, '', '/');
          setLinkPage(null);
        }}
      />
    );
  }
  if (session.status === 'loading') {
    // A breathing dot while the session is read: the page is not blank, and says nothing it does not know yet.
    return (
      <main className="nv-aura grid min-h-dvh place-items-center" aria-busy="true">
        <span className="nv-dot nv-dot--live" role="status" aria-label="Chargement d’Impera" />
      </main>
    );
  }
  if (session.status === 'unreachable') return <Unreachable answered={session.answered} />;
  if (session.status === 'signed_out') {
    return (
      <SignInPage
        onSignedIn={refresh}
        notice={hasEnded ? 'Ta session a pris fin. Reconnecte-toi pour continuer.' : null}
        confirmation={passwordChanged === null ? null : PASSWORD_CHANGED_NOTICE}
        email={passwordChanged}
      />
    );
  }
  if (session.status === 'second_factor_required') {
    return <SecondFactorPage onActivated={refresh} onSignOut={leave} />;
  }
  return (
    <>
      {/* The same user kept offline then read again keeps the same app: only another user makes a new one. */}
      <SignedIn
        key={JSON.stringify(session.user)}
        user={session.user}
        onSignOut={leave}
        // In a view (EQ-19) the member's first steps are his: his welcome and his backup codes never show to the viewer.
        firstSteps={
          session.status === 'signed_in' && session.user.viewAs === null ? session.firstSteps : NOTHING_LEFT
        }
      />
      {signOutFailed ? (
        <p className="nv-signout-failed nv-glass nv-glass--thick" role="alert">
          La déconnexion n’a pas abouti : réessaie.
        </p>
      ) : null}
    </>
  );
}

/** The dashboard itself: one router per signed-in user, so a new session starts on a clean state. */
function SignedIn({
  user,
  onSignOut,
  firstSteps = NOTHING_LEFT,
}: RouterContext & { firstSteps?: FirstSteps }): JSX.Element {
  const [router] = useState(() => createAppRouter({ user, onSignOut }));
  // The backup codes of the activation, left without being said kept (a reload on their screen): shown again while
  // the server still gives them, before anything else. `checking` while it is asked.
  const [unkept, setUnkept] = useState<UnkeptBackupCodes | 'checking' | null>(
    firstSteps.codesKept ? null : 'checking',
  );
  useEffect(() => {
    if (firstSteps.codesKept) return undefined;
    // Sécurité says so too, on any tab, until new ones are made (COUV-08).
    markCodesUnconfirmed();
    let isGone = false;
    void unkeptBackupCodes().then((codes) => {
      if (!isGone) setUnkept(codes);
    });
    return () => {
      isGone = true;
    };
  }, [firstSteps.codesKept]);
  // Shown until it was seen once, whatever the device or the reloads in between (recette 27/11, A8); any step, or
  // « plus tard », opens the app on its page.
  const [welcome, setWelcome] = useState(() => (firstSteps.welcomed ? null : welcomeRoleOf(user)));
  // The address she opened, read before the welcome takes its place: its last button resumes it (recette L08-B08).
  const [asked] = useState(() => askedAddress(window.location));
  const [queryClient] = useState(createQueryClient);
  // The first screen's file is fetched before the router draws: the loading view stays until there is a page to show.
  const [isScreenReady, setScreenReady] = useState(false);
  useEffect(() => {
    if (welcome !== null) return;
    void router.load().finally(() => {
      setScreenReady(true);
    });
  }, [router, welcome]);
  // The page's own errors go to the API while signed in (OPS-18), each with the template of the route it happened on.
  useEffect(() => listenForErrors(() => router.state.matches.at(-1)?.fullPath), [router]);
  // A touched notification opens its page here, without a reload (public/sw.js).
  useEffect(
    () =>
      listenForNotificationOpens((path) => {
        void router.navigate({ href: path });
      }),
    [router],
  );
  if (unkept === 'checking' || (unkept === null && welcome === null && !isScreenReady)) {
    return (
      <main className="nv-aura grid min-h-dvh place-items-center" aria-busy="true">
        <span className="nv-dot nv-dot--live" role="status" aria-label="Chargement d’Impera" />
      </main>
    );
  }
  if (unkept !== null) {
    return (
      <main className="nv-aura grid min-h-dvh place-items-center px-4 py-10">
        <div className="nv-plate nv-plate--pad flex w-full max-w-md flex-col gap-5">
          <PublicBrand page="Validation en deux étapes" />
          <BackupCodes
            codes={unkept.backupCodes}
            shownUntil={new Date(unkept.shownUntil)}
            onDone={() => {
              void markFirstStep('codes-kept');
              setUnkept(null);
            }}
          />
        </div>
      </main>
    );
  }
  return (
    <QueryClientProvider client={queryClient}>
      {welcome === null ? (
        <RouterProvider router={router} context={{ user, onSignOut }} />
      ) : (
        <FirstWelcome
          user={user}
          role={welcome}
          asked={asked}
          onGo={(to) => {
            void markFirstStep('welcomed');
            // Leaving for the home screen (« Plus tard », « Ouvrir le Dashboard », « Voir ma journée ») goes back to
            // the page asked on the way in instead: a link, a notification touched meanwhile (recette 04/12, L07-10).
            // A step that opens its own page is pushed, so that the guide it opens offers « ← Retour » (L03-03).
            const asked = router.history.location;
            if (leaveWelcomeFor(to, asked.pathname)) router.history.replace(asked.href);
            else if (asked.pathname === to) router.history.replace(to);
            else router.history.push(to);
            setWelcome(null);
          }}
        />
      )}
    </QueryClientProvider>
  );
}
