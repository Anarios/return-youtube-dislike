function isToolbarPopup() {
  try {
    return browser.extension?.getViews?.({ type: "popup" }).includes(window) === true;
  } catch (_) {
    return false;
  }
}

function closeToolbarPopup() {
  if (isToolbarPopup()) window.close();
}

function openPopupPageInTab(targetId) {
  return browser.tabs.create({ url: `${browser.runtime.getURL("popup.html")}#${targetId}`, active: true });
}

function openVoteConsentPageInTab({ allowVoteSubmission }) {
  const url = `${browser.runtime.getURL("consent.html")}?feature=voteOptIn${allowVoteSubmission ? "&submission=allow" : ""}`;
  return browser.tabs.create({ url, active: true });
}

// Allow on the consent page leads back to the sign-in button that was used.
function openSignInConsentPage(buttonId) {
  const inToolbar = isToolbarPopup();
  const returnTo = (!inToolbar && window.location.hash.slice(1)) || buttonId;
  const url = `${browser.runtime.getURL("consent.html")}?feature=account&return=${encodeURIComponent(returnTo)}`;
  if (inToolbar) return browser.tabs.create({ url, active: true });
  window.location.replace(url);
}

export { closeToolbarPopup, isToolbarPopup, openPopupPageInTab, openSignInConsentPage, openVoteConsentPageInTab };
