import { initPremiumAnalytics, teardownPremiumAnalytics, updatePremiumSession } from "./premiumAnalytics";
import {
  initPremiumTeaser,
  refreshPremiumTeaser,
  setTeaserSuppressed,
  TEASER_SUPPRESSION_REASON_PREMIUM,
} from "./premiumAnalytics/teaser";
import { hideSignInNotice, showSignInNotice } from "./premiumAnalytics/sign-in-notice";
import { ACCOUNT_SESSION_KEYS, isSignInEnded } from "./account-session";
import { isPrivateBrowsingContext } from "./private-browsing";
import { getBrowser } from "./utils";
import { hasFeaturePermission, onDataPermissionsChanged } from "./core-data-consent";
import { hasAuthenticationDataPermission, usesFirefoxDataCollectionConsent } from "./data-collection-permissions";

let patreonState = {
  authenticated: false,
  user: null,
  sessionToken: null,
  signInEnded: false,
};
let premiumGeneration = 0;
let sessionGeneration = 0;
const COUNTS_SUPPRESSION_REASON = "counts";
const ORPHANED_SUPPRESSION_REASON = "orphaned";
const SIGN_IN_ENDED_SUPPRESSION_REASON = "sign-in-ended";

// Turning off or updating the extension leaves this script running in open tabs
// without extension APIs, so the panels would show raw message keys and no data.
function removePremiumFeaturesIfOrphaned() {
  if (getBrowser()?.runtime?.id) return;
  document.removeEventListener("yt-navigate-finish", removePremiumFeaturesIfOrphaned, true);
  premiumGeneration++;
  sessionGeneration++;
  setTeaserSuppressed(true, ORPHANED_SUPPRESSION_REASON);
  disablePremiumFeatures();
}

function initPatreonFeatures() {
  if (isPrivateBrowsingContext()) return;
  document.addEventListener("yt-navigate-finish", removePremiumFeaturesIfOrphaned, true);
  if (usesFirefoxDataCollectionConsent()) setTeaserSuppressed(true, COUNTS_SUPPRESSION_REASON);
  initPremiumTeaser();
  if (usesFirefoxDataCollectionConsent()) enablePremiumFeatures();
  const loadCachedSession = (granted, generation) => {
    if (generation !== sessionGeneration) return;
    if (!granted) {
      clearPatreonState();
      return;
    }

    chrome.storage.sync.get(ACCOUNT_SESSION_KEYS, (data) => {
      if (generation !== sessionGeneration) return;
      if (data.patreonAuthenticated && data.patreonUser && data.patreonSessionToken) {
        applySignedInAccount(data.patreonUser, data.patreonSessionToken);
      } else if (isSignInEnded(data)) {
        endSignIn();
      } else if (patreonState.authenticated || patreonState.signInEnded) {
        clearPatreonState();
      }
    });
  };

  const restoreSession = () => {
    const generation = ++sessionGeneration;
    if (usesFirefoxDataCollectionConsent()) {
      void hasAuthenticationDataPermission().then((granted) => loadCachedSession(granted, generation));
    } else {
      loadCachedSession(true, generation);
    }
  };
  restoreSession();

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync" && ACCOUNT_SESSION_KEYS.some((key) => key in changes)) restoreSession();
  });

  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.message === "patreon_status_changed") {
      const generation = ++sessionGeneration;
      if (!request.authenticated) {
        if (request.signInEnded) endSignIn();
        else clearPatreonState();
        return;
      }
      const applyStatus = (granted) => {
        if (generation !== sessionGeneration) return;
        if (!granted || !request.user || !request.sessionToken) {
          clearPatreonState();
          return;
        }

        applySignedInAccount(request.user, request.sessionToken);
      };

      if (usesFirefoxDataCollectionConsent()) {
        hasAuthenticationDataPermission().then(applyStatus);
      } else {
        applyStatus(true);
      }
    }
  });

  onDataPermissionsChanged(({ added, removed }) => {
    const accountCategories = ["authenticationInfo", "personallyIdentifyingInfo"];
    if (removed.some((permission) => accountCategories.includes(permission))) {
      sessionGeneration++;
      clearPatreonState();
    } else if (added.some((permission) => accountCategories.includes(permission))) {
      restoreSession();
    }
    if (removed.includes("browsingActivity")) {
      premiumGeneration++;
      setTeaserSuppressed(true, COUNTS_SUPPRESSION_REASON);
      updatePremiumSession({ token: null, active: false });
      disablePremiumFeatures();
    } else if (added.includes("browsingActivity")) {
      enablePremiumFeatures();
    }
    refreshPremiumTeaser();
  });
}

function applySignedInAccount(user, sessionToken) {
  patreonState.authenticated = true;
  patreonState.user = user;
  patreonState.sessionToken = sessionToken;
  patreonState.signInEnded = false;
  enablePremiumFeatures();
}

function endSignIn() {
  if (!patreonState.signInEnded) clearPatreonState({ signInEnded: true });
}

function clearPatreonState({ signInEnded = false } = {}) {
  premiumGeneration++;
  patreonState.authenticated = false;
  patreonState.user = null;
  patreonState.sessionToken = null;
  patreonState.signInEnded = signInEnded;
  setTeaserSuppressed(signInEnded, SIGN_IN_ENDED_SUPPRESSION_REASON);
  updatePremiumSession({ token: null, active: false });
  disablePremiumFeatures();
  if (signInEnded || usesFirefoxDataCollectionConsent()) enablePremiumFeatures();
}

function enablePremiumFeatures() {
  const generation = ++premiumGeneration;
  const applyPermission = (granted) => {
    if (generation !== premiumGeneration) return;
    if (usesFirefoxDataCollectionConsent()) setTeaserSuppressed(!granted, COUNTS_SUPPRESSION_REASON);
    if (!granted) {
      updatePremiumSession({ token: null, active: false });
      disablePremiumFeatures();
      return;
    }
    if (!patreonState.authenticated) {
      if (patreonState.signInEnded) {
        initPremiumAnalytics();
        showSignInNotice();
      }
      return;
    }
    hideSignInNotice();
    updatePremiumSession({
      token: patreonState.sessionToken,
      active: patreonState.user?.hasActiveMembership,
      membershipTier: patreonState.user?.membershipTier,
    });
    if (patreonState.user?.hasActiveMembership && patreonState.user?.membershipTier === "premium") {
      setTeaserSuppressed(true, TEASER_SUPPRESSION_REASON_PREMIUM);
      initPremiumAnalytics();
    }
    setTeaserSuppressed(false, SIGN_IN_ENDED_SUPPRESSION_REASON);
  };
  if (usesFirefoxDataCollectionConsent()) {
    void hasFeaturePermission("counts").then(applyPermission, () => applyPermission(false));
  } else {
    applyPermission(true);
  }
}

function disablePremiumFeatures() {
  const premiumElements = document.querySelectorAll(".ryd-premium-feature");
  hideSignInNotice();
  premiumElements.forEach((el) => el.remove());
  teardownPremiumAnalytics();
  setTeaserSuppressed(false, TEASER_SUPPRESSION_REASON_PREMIUM);
}

function isPatreonUser() {
  return patreonState.authenticated && patreonState.user?.hasActiveMembership;
}

function getPatreonTier() {
  return patreonState.user?.membershipTier || "none";
}

export { initPatreonFeatures, isPatreonUser, getPatreonTier, patreonState };
