import { SIGN_IN_AGAIN_MESSAGE } from "./account-session";
import { getGitHubLoginErrorMessage } from "./github-login-error";
import { localize } from "./utils";

function requestSignInAgain() {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage({ message: SIGN_IN_AGAIN_MESSAGE }, (response) => {
        resolve(chrome.runtime.lastError ? { success: false } : (response ?? { success: false }));
      });
    } catch {
      resolve({ success: false });
    }
  });
}

function failureText({ provider, error }) {
  return provider === "github" ? getGitHubLoginErrorMessage(error, localize) : localize("patreonLoginCompleteFailed");
}

export function bindSignInAgain(button, showError) {
  for (const type of ["keydown", "keyup"]) {
    button.addEventListener(type, (event) => {
      if (event.key === " " || event.key === "Enter") event.stopPropagation();
    });
  }
  button.addEventListener("click", async () => {
    button.disabled = true;
    showError("");
    const result = await requestSignInAgain();
    button.disabled = false;
    if (!result.success) showError(failureText(result));
  });
}
