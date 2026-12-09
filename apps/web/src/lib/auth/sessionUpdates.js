/*
 * Runs next-auth session updates one at a time.
 *
 * Each update() POSTs whatever session cookie the browser holds at that moment,
 * and the cookie in the last response to land wins. Two updates in flight at
 * once can therefore undo each other: on a new "Login as Landlord" sign-up,
 * GoogleSignupTracker's update could re-read role "student" before the landlord
 * switch saved, land last, and put the account back to student. Queueing them
 * means each update starts from the cookie the previous one left.
 */
let queue = Promise.resolve();

export function queueSessionUpdate(task) {
  const run = queue.then(task, task);
  queue = run.catch(() => {});
  return run;
}
