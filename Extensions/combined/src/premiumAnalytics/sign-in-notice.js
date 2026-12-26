import { bindSignInAgain } from "../sign-in-again";
import { localize } from "../utils";
import { analyticsState } from "./state";
import { createRetryTimer } from "./utils";

const PANEL_RETRY_DELAY_MS = 500;
const SIGNED_OUT_CLASS = "is-signed-out";

const panelRetry = createRetryTimer(() => attachNotice(), PANEL_RETRY_DELAY_MS);
let notice = null;

export function showSignInNotice() {
  if (!notice) {
    notice = createNotice();
    document.addEventListener("yt-navigate-finish", attachNotice, { passive: true });
  }
  attachNotice();
}

export function hideSignInNotice() {
  if (!notice) return;
  document.removeEventListener("yt-navigate-finish", attachNotice);
  panelRetry.cancel();
  notice.closest(`.${SIGNED_OUT_CLASS}`)?.classList.remove(SIGNED_OUT_CLASS);
  notice.remove();
  notice = null;
}

function attachNotice() {
  if (!notice) return;
  const panel = analyticsState.panelElement;
  if (!panel?.isConnected) {
    if (analyticsState.currentVideoId) panelRetry.schedule();
    return;
  }
  if (panel.contains(notice)) return;
  panel.classList.add(SIGNED_OUT_CLASS);
  panel.querySelector(".ryd-analytics__header").after(notice);
}

function createNotice() {
  const root = document.createElement("div");
  root.className = "ryd-analytics__sign-in";
  const message = document.createElement("p");
  message.textContent = localize("signInEnded_message");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "ryd-analytics__sign-in-button";
  button.textContent = localize("signInEnded_action");
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  bindSignInAgain(button, (text) => {
    status.textContent = text;
  });
  root.append(message, button, status);
  return root;
}
