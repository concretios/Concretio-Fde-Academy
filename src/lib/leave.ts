// Signing out from the UI: progress that could not be saved is never wiped without asking first.
import { getAuth, signOut } from './auth';
import { ask } from '../ui/confirm';

/** Signs out, asking first when confirmFirst is set. True when signed out, false when the person chose to stay. */
export async function leaveAccount(confirmFirst: boolean): Promise<boolean> {
  // A save already failing gets the "not saved" question below, so it does not ask twice.
  if (confirmFirst && getAuth().sync !== 'error'
    && !(await ask({ title: 'Sign out?', body: 'You will need to sign in again to continue your courses.', confirmLabel: 'Sign out', tone: 'primary', cancelFirst: true }))) return false;
  if (await signOut()) return true;
  if (!(await ask({
    title: 'Progress not saved',
    body: 'Your latest progress could not be saved to your account, so signing out now loses it on this device. Stay signed in and try again in a moment, or sign out anyway.',
    confirmLabel: 'Sign out anyway', tone: 'danger', cancelFirst: true,
  }))) return false;
  return signOut(true);
}
