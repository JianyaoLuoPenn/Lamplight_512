import { useState, type FormEvent } from "react";
import { Lamp, PixelIcon } from "./PixelArt";
import type { Lamplight } from "./lib/useLamplight";
import { messageFor } from "./lib/rules";

/** Email one-time-code sign-in, in the front-desk parchment style. */
export function SignInScreen({ lp }: { lp: Lamplight }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [stage, setStage] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode(event?: FormEvent) {
    event?.preventDefault();
    const address = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (!lp.online) {
      setError(messageFor("offline"));
      return;
    }
    setBusy(true);
    setError(null);
    const { error: failure } = await lp.actions.sendCode(address);
    setBusy(false);
    if (failure) setError(/rate|seconds|too many/i.test(failure) ? "Too many codes requested. Please wait a minute and try again." : "We couldn’t send a code just now. Please try again.");
    else setStage("code");
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    const token = code.replace(/\s/g, "");
    if (!/^\d{6,10}$/.test(token)) {
      setError("Enter the code from your email.");
      return;
    }
    setBusy(true);
    setError(null);
    const { error: failure } = await lp.actions.verifyCode(email.trim().toLowerCase(), token);
    setBusy(false);
    if (failure) setError("That code didn’t work or has expired. Request a new one.");
  }

  return (
    <section className="auth-scene" aria-label="Sign in">
      <div className="auth-lamp" aria-hidden="true"><Lamp quietness={3} /></div>
      <form className="parchment auth-card" onSubmit={stage === "email" ? sendCode : verify} noValidate>
        <div className="eyebrow">THE LIBRARY REGISTER</div>
        <h2>{stage === "email" ? "Sign in with your email." : "Check your inbox."}</h2>
        {stage === "email" ? (
          <>
            <p>We’ll email you a one-time code. Any email works.</p>
            <label className="auth-label" htmlFor="auth-email">Email</label>
            <input id="auth-email" className="auth-input" type="email" inputMode="email" autoComplete="email"
              autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} disabled={busy} required />
          </>
        ) : (
          <>
            <p>Enter the code we sent to <strong>{email.trim()}</strong>.</p>
            <label className="auth-label" htmlFor="auth-code">Code</label>
            <input id="auth-code" className="auth-input auth-code" inputMode="numeric" autoComplete="one-time-code"
              pattern="[0-9]*" maxLength={10} value={code} onChange={(e) => setCode(e.target.value)} disabled={busy} required autoFocus />
          </>
        )}
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button className="wood-button" type="submit" disabled={busy}>
          {busy ? "One moment…" : stage === "email" ? "Send my code" : "Sign in"} <PixelIcon name="arrow" />
        </button>
        {stage === "code" && (
          <div className="auth-secondary">
            <button type="button" className="text-button" disabled={busy} onClick={() => void sendCode()}>Send a new code</button>
            <button type="button" className="text-button" disabled={busy} onClick={() => { setStage("email"); setCode(""); setError(null); }}>Use another email</button>
          </div>
        )}
        <p className="auth-fineprint">
          Signing in confirms only that you can read this inbox. It is not Penn identity verification. Other students see your nickname, never your email.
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
