import { useEffect, useRef, useState } from 'react';
import { deleteAccount, logIn, logOut, signUp, useAccount } from '../state/accountStore.js';
import { useOutbox } from '../state/outbox.js';
import { toast, ui, useUI } from '../state/uiStores.js';
import Dialog, { CloseButton } from './Dialog.jsx';

function Field({ label, hint, ...input }) {
  return (
    <label className="account-field">
      <span>{label}</span>
      <input {...input} />
      {hint && <small>{hint}</small>}
    </label>
  );
}

// One place for the wait and the error of whichever form is showing
function useSubmit(action, done) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const details = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError('');
    try {
      done(await action(details));
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };
  return { busy, error, submit };
}

const Problem = ({ children }) => <p className="account-error" role="alert">{children}</p>;

function Enter({ expired, email, firstRef, close }) {
  const [joining, setJoining] = useState(false);
  const isNew = joining && !expired;
  const { busy, error, submit } = useSubmit(isNew ? signUp : logIn, (user) => {
    close();
    toast(isNew ? `Welcome, ${user.name}. Your listening is now saved to your account.` : `Welcome back, ${user.name}.`);
  });
  return (
    <>
      {expired
        ? <p>You’ve been logged out. Log in again to carry on saving; nothing here has been lost.</p>
        : (
          <div className="flow-switch" role="group" aria-label="Log in or sign up">
            <button type="button" className="flow-btn" aria-pressed={!isNew} onClick={() => setJoining(false)}>Log in</button>
            <button type="button" className="flow-btn" aria-pressed={isNew} onClick={() => setJoining(true)}>Sign up</button>
          </div>
        )}
      <form className="account-form" key={isNew ? 'new' : 'back'} onSubmit={submit}>
        {isNew && <Field label="Name" name="name" autoComplete="name" required maxLength="60" />}
        <label className="account-field">
          <span>Email</span>
          <input ref={firstRef} type="email" name="email" autoComplete="email" required maxLength="255" defaultValue={expired ? email : ''} />
        </label>
        <Field
          label="Password"
          type="password"
          name="password"
          autoComplete={isNew ? 'new-password' : 'current-password'}
          required
          minLength={isNew ? 8 : undefined}
          hint={isNew ? 'At least 8 characters' : ''}
        />
        {error && <Problem>{error}</Problem>}
        <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'One moment…' : isNew ? 'Create account' : 'Log in'}</button>
      </form>
      {!expired && <p className="account-small">What you’ve already played in this browser joins your account.</p>}
    </>
  );
}

function DeleteAccount({ close }) {
  const { busy, error, submit } = useSubmit(({ password }) => deleteAccount(password), () => { close(); toast('Your account and everything in it has been deleted.'); });
  return (
    <details className="account-delete">
      <summary>Delete account</summary>
      <form className="account-form" onSubmit={submit}>
        <p>This deletes your sessions, diary, likes and journeys from the database and this browser. It can’t be undone.</p>
        <Field label="Your password" type="password" name="password" autoComplete="current-password" required />
        {error && <Problem>{error}</Problem>}
        <button type="submit" className="btn-secondary" disabled={busy}>Delete my account for good</button>
      </form>
    </details>
  );
}

function Inside({ user, close }) {
  const waiting = useOutbox().length;
  const { busy, error, submit } = useSubmit(logOut, () => { close(); toast('Logged out. Your listening is safe in your account.'); });
  return (
    <>
      <div>
        <p className="account-name">{user.name}</p>
        <p>{user.email}</p>
      </div>
      <p role="status">
        {waiting === 0
          ? 'Everything is saved to your account.'
          : `${waiting} change${waiting === 1 ? ' is' : 's are'} waiting for the server. They’ll be saved when it’s back.`}
      </p>
      {error && <Problem>{error}</Problem>}
      <form onSubmit={submit}>
        <button type="submit" className="btn-primary" disabled={busy}>Log out</button>
      </form>
      <DeleteAccount close={close} />
    </>
  );
}

export default function AccountDialog() {
  const { open } = useUI();
  const { user, expired } = useAccount();
  const firstRef = useRef(null);
  const [visit, setVisit] = useState(0);
  const close = () => ui.close('account');
  // Each opening starts clean: no password or error left from the last one
  useEffect(() => { if (!open.account) setVisit((v) => v + 1); }, [open.account]);
  const inside = user && !expired;
  return (
    <Dialog open={open.account} onClose={close} labelledBy="accountTitle" initialFocus={inside ? undefined : firstRef}>
      <div className="modal-dialog modal-sm">
        <div className="modal-header">
          <h2 id="accountTitle" className="modal-title">{inside ? 'Your account' : 'Save your listening'}</h2>
          <CloseButton label="Close account" onClick={close} />
        </div>
        <div className="modal-body" key={visit}>
          {inside ? <Inside user={user} close={close} /> : <Enter expired={expired} email={user?.email} firstRef={firstRef} close={close} />}
        </div>
      </div>
    </Dialog>
  );
}
