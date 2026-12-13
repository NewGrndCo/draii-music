export const MAILING_PROMPT_STORAGE_KEY = 'mailingListPromptSeen';

export const hasSeenMailingPrompt = () => {
  try { return !!localStorage.getItem(MAILING_PROMPT_STORAGE_KEY); }
  catch { return false; }
};
