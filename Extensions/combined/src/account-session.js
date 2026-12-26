export const ACCOUNT_SESSION_KEYS = ["patreonAuthenticated", "patreonUser", "patreonSessionToken"];
export const SESSION_REJECTED_MESSAGE = "patreon_session_rejected";
export const SIGN_IN_AGAIN_MESSAGE = "ryd_sign_in_again";
export const SIGN_IN_AGAIN_HASH = "#sign-in-again";

export function isAccountChange(changes, area) {
  return area === "sync" && ACCOUNT_SESSION_KEYS.some((key) => key in changes);
}

export function accountProvider(user) {
  return user?.authProvider === "github" ? "github" : "patreon";
}

export function isPremiumMember(user) {
  return user?.hasActiveMembership === true && user.membershipTier === "premium";
}

export function hasSavedAccount(account) {
  return Boolean(account?.patreonUser && account.patreonSessionToken);
}

export function hasSavedMembership(account) {
  return hasSavedAccount(account) && account.patreonUser.hasActiveMembership === true;
}

export function isSignInEnded(account) {
  return hasSavedAccount(account) && account.patreonAuthenticated === false;
}
