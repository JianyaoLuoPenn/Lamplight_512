// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing. See ATTRIBUTIONS.md.
import { useState, type FormEvent } from "react";
import { Lamp, PixelIcon } from "./PixelArt";
import type { Lamplight } from "./lib/useLamplight";
import { messageFor, passwordError, usernameError } from "./lib/rules";

/** Username + password sign-in / sign-up, in the front-desk parchment style. */
export function SignInScreen({ lp }: { lp: Lamplight }) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!lp.online) { setError(messageFor("offline")); return; }
    const problem = usernameError(username) ?? (mode === "signup" ? passwordError(password) : password ? null : "Enter your password.");
    if (problem) { setError(problem); return; }
    if (mode === "signup" && password !== confirm) { setError("The two passwords don’t match."); return; }
    setBusy(true);
    setError(null);
    const { error: failure } = mode === "signup" ? await lp.actions.signUp(username, password) : await lp.actions.signIn(username, password);
    setBusy(false);
    if (failure) setError(failure);
  }

  function switchMode(next: "signin" | "signup") {
    setMode(next);
    setError(null);
    setPassword("");
    setConfirm("");
  }

  return (
    <section className="auth-scene" aria-label={mode === "signin" ? "Sign in" : "Create an account"}>
      <div className="auth-lamp" aria-hidden="true"><Lamp quietness={3} /></div>
      <form className="parchment auth-card" onSubmit={submit} noValidate>
        <div className="eyebrow">THE LIBRARY REGISTER</div>
        <div className="auth-tabs" role="tablist" aria-label="Account">
          <button type="button" role="tab" aria-selected={mode === "signin"} className={mode === "signin" ? "active" : ""} onClick={() => switchMode("signin")}>Sign in</button>
          <button type="button" role="tab" aria-selected={mode === "signup"} className={mode === "signup" ? "active" : ""} onClick={() => switchMode("signup")}>Create account</button>
        </div>
        <h2>{mode === "signin" ? "Welcome back." : "Sign the register."}</h2>
        <label className="auth-label" htmlFor="auth-username">Username</label>
        <input id="auth-username" className="auth-input" autoComplete="username" autoCapitalize="none" autoCorrect="off"
          spellCheck={false} maxLength={20} value={username} onChange={(e) => setUsername(e.target.value)} disabled={busy} required />
        {mode === "signup" && <p className="auth-fineprint">Private — only used to sign in, and it can’t be changed. Others see your nickname instead.</p>}
        <label className="auth-label" htmlFor="auth-password">Password</label>
        <input id="auth-password" className="auth-input" type="password" autoComplete={mode === "signin" ? "current-password" : "new-password"}
          maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} disabled={busy} required />
        {mode === "signup" && <>
          <label className="auth-label" htmlFor="auth-confirm">Confirm password</label>
          <input id="auth-confirm" className="auth-input" type="password" autoComplete="new-password"
            maxLength={72} value={confirm} onChange={(e) => setConfirm(e.target.value)} disabled={busy} required />
        </>}
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button className="wood-button" type="submit" disabled={busy}>
          {busy ? "One moment…" : mode === "signin" ? "Sign in" : "Create account"} <PixelIcon name="arrow" />
        </button>
        <p className="auth-fineprint">
          {mode === "signin" ? "Forgot your password? Ask the Lamplight admin to reset it. " : ""}
          A Lamplight account is not Penn identity verification. Other students see only your nickname.
        </p>
      </form>
    </section>
  );
}

export function NicknameScreen({ lp, initial = "", onDone }: { lp: Lamplight; initial?: string; onDone?: () => void }) {
  const [nickname, setNickname] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await lp.actions.setNickname(nickname.trim());
    setBusy(false);
    if (!result.ok) setError(messageFor(result.code));
    else onDone?.();
  }
  return (
    <section className="auth-scene" aria-label="Choose a nickname">
      <div className="auth-lamp" aria-hidden="true"><Lamp quietness={3} /></div>
      <form className="parchment auth-card" onSubmit={submit}>
        <div className="eyebrow">SIGN THE REGISTER</div>
        <h2>What should others call you?</h2>
        <p>Your nickname is the only name other students see.</p>
        <label className="auth-label" htmlFor="nickname">Nickname</label>
        <input id="nickname" className="auth-input" maxLength={24} autoComplete="nickname" value={nickname}
          onChange={(e) => setNickname(e.target.value)} disabled={busy} required autoFocus />
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button className="wood-button" type="submit" disabled={busy || !nickname.trim()}>
          {busy ? "Saving…" : "Continue"} <PixelIcon name="arrow" />
        </button>
      </form>
    </section>
  );
}
