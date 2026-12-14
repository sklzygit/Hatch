import {
  Copy,
  Check,
  CircleUserRound,
  BookMarked,
  ArrowRight,
  LockKeyhole,
} from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import { Channel, invoke } from "@tauri-apps/api/core";

function DeviceCode({ code }) {
  const [status, setStatus] = useState("");
  const value = useRef(null);
  useEffect(() => {
    if (status !== "copied") return;
    const timer = setTimeout(() => setStatus(""), 2200);
    return () => clearTimeout(timer);
  }, [status]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setStatus("copied");
    } catch {
      if (!value.current) return;
      window.getSelection()?.selectAllChildren(value.current);
      setStatus("manual");
    }
  }

  return (
    <div className="deviceCode">
      <code ref={value}>{code}</code>
      <button type="button" onClick={copy} aria-live="polite">
        {status === "copied" ? <><Check /> Copied</> : <><Copy /> Copy code</>}
      </button>
      {status === "manual" && <span role="status">Press Ctrl+C to copy the selected code.</span>}
    </div>
  );
}

export function AccountAvatar({ profile }) {
  const [broken, setBroken] = useState("");
  const src = profile?.avatar;
  if (!profile?.login) return <CircleUserRound />;
  if (
    !src ||
    broken === src ||
    !src.startsWith("https://avatars.githubusercontent.com/")
  )
    return (
      <span aria-hidden="true" className="accountAvatar">
        {profile.login[0].toUpperCase()}
      </span>
    );
  return (
    <img
      className="accountAvatar"
      src={src}
      alt=""
      referrerPolicy="no-referrer"
      crossOrigin="anonymous"
      onError={() => setBroken(src)}
    />
  );
}
export default function GitHubAccount({ pick, back, profile, setProfile }) {
  const login = profile?.login;
  const [code, setCode] = useState(""),
    [error, fail] = useState(""),
    [pending, wait] = useState(false),
    [starred, stars] = useState(false),
    [page, go] = useState(1),
    [data, list] = useState(null),
    [retry, reload] = useState(0);
  const signing = useRef(false);
  useEffect(() => {
    return () => {
      if (signing.current) {
        signing.current = false;
        invoke("github_logout").catch(() => {});
      }
    };
  }, []);
  useEffect(() => {
    if (!login) return;
    let live = true;
    list(null);
    fail("");
    invoke("github_repos", { starred, page })
      .then((result) => {
        if (live) list(result);
      })
      .catch((e) => {
        if (!live) return;
        if (String(e) === "Sign in to GitHub again.") {
          setProfile(null);
        }
        fail(String(e));
      });
    return () => {
      live = false;
    };
  }, [login, starred, page, retry]);
  async function signIn() {
    signing.current = true;
    wait(true);
    fail("");
    try {
      const channel = new Channel();
      channel.onmessage = setCode;
      const user = await invoke("github_login", { code: channel });
      if (signing.current) setProfile(user);
    } catch (e) {
      fail(String(e));
    } finally {
      signing.current = false;
      wait(false);
      setCode("");
    }
  }
  return (
    <div className="accountPanel">
      <div className="libraryTitle">
        <h1>GitHub</h1>
        {pending && <button onClick={back}>Cancel sign-in</button>}
      </div>
      {!login ? (
        <>
          {pending ? (
            code ? (
              <>
                <p>Enter this code on GitHub to approve Hatch.</p>
                <DeviceCode key={code} code={code} />
                <button
                  className="primary"
                  onClick={() =>
                    invoke("github_device_page").catch((e) => fail(String(e)))
                  }
                >
                  Open GitHub
                </button>
              </>
            ) : (
              <p role="status">Waiting for GitHub…</p>
            )
          ) : (
            <>
              <p>
                Browse your repositories and stars. Choose which repositories
                Hatch can read on GitHub. Discover uses your account for higher public search and download check limits. Hatch remembers your sign-in on this PC and renews access automatically.
              </p>
              <button className="primary" onClick={signIn}>
                Sign in with GitHub
              </button>
            </>
          )}
        </>
      ) : (
        <>
          <div className="accountIdentity">
            <strong>
              <AccountAvatar profile={profile} />@{login}
            </strong>
            <button
              onClick={async () => {
                try {
                  await invoke("github_logout");
                  setProfile(null);
                  back();
                } catch (e) {
                  fail(String(e));
                }
              }}
            >
              Sign out
            </button>
          </div>
          <div className="tabs">
            {["Your repositories", "Starred"].map((label, i) => (
              <button
                key={label}
                aria-pressed={starred === !!i}
                onClick={() => {
                  stars(!!i);
                  go(1);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {!data && !error && <p role="status">Loading repositories…</p>}
          {data && (
            <>
              <div className="accountRepos" key={page + ":" + starred}>
                {data.repos.map((repo) => (
                  <button key={repo.slug} onClick={() => pick(repo)}>
                    <BookMarked />
                    <span>{repo.slug}</span>
                    {repo.private && (
                      <small>
                        <LockKeyhole /> Private
                      </small>
                    )}
                    <ArrowRight />
                  </button>
                ))}
                {!data.repos.length && (
                  <p>
                    No repositories available here. Check the access you granted
                    Hatch on GitHub.
                  </p>
                )}
              </div>
              <div className="actions">
                {page > 1 && (
                  <button onClick={() => go(page - 1)}>Previous</button>
                )}
                {data.more && (
                  <button onClick={() => go(page + 1)}>Next</button>
                )}
              </div>
            </>
          )}
        </>
      )}
      {error && (
        <>
          <p role="alert">{error}</p>
          {login && <button onClick={() => reload(retry + 1)}>Retry</button>}
        </>
      )}
    </div>
  );
}
