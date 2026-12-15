const SEEN_KEY = 'mailingListPromptSeen';
const JOINED_KEY = 'mailingListSignupCompleted';
let seenInPage = false;
let joinedInPage = false;

function read(key: string) {
  try { return localStorage.getItem(key) === 'true'; }
  catch { return false; }
}

function write(key: string) {
  try { localStorage.setItem(key, 'true'); } catch { /* continue without persistence */ }
}

export const hasJoinedMailingList = () => joinedInPage || read(JOINED_KEY);
export const hasSeenMailingPrompt = () => seenInPage || read(SEEN_KEY) || hasJoinedMailingList();

export function rememberMailingPrompt(joined = false) {
  seenInPage = true;
  write(SEEN_KEY);
  if (joined) {
    joinedInPage = true;
    write(JOINED_KEY);
  }
}
