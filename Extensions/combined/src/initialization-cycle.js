function createInitializationCycleRunner(runCycle) {
  if (typeof runCycle !== "function") {
    throw new TypeError("An initialization cycle function is required.");
  }

  let activePromise = null;
  let rerunRequested = false;

  async function request() {
    if (activePromise) {
      rerunRequested = true;
      return activePromise;
    }

    activePromise = (async () => {
      do {
        rerunRequested = false;
        await runCycle();
      } while (rerunRequested);
    })();

    try {
      return await activePromise;
    } finally {
      activePromise = null;
    }
  }

  return {
    isRunning: () => activePromise !== null,
    request,
  };
}

function pendingNavigationControlsAreReady({
  currentControls,
  destinationVideoId,
  previousControls,
  shortsControlsVideoId = null,
}) {
  if (!previousControls) return true;

  const sameControls =
    currentControls.buttons === previousControls.buttons &&
    currentControls.likeButton === previousControls.likeButton &&
    currentControls.dislikeButton === previousControls.dislikeButton &&
    currentControls.nativeLikeButton === previousControls.nativeLikeButton &&
    currentControls.nativeDislikeButton === previousControls.nativeDislikeButton;
  if (!sameControls) return true;

  return Boolean(destinationVideoId && shortsControlsVideoId === destinationVideoId);
}

function pendingIncompleteShortsControlsCanInitialize({ destinationVideoId, isShortsRoute, previousVideoId }) {
  return Boolean(isShortsRoute && destinationVideoId && previousVideoId && destinationVideoId !== previousVideoId);
}

function reactionControlsCanInitialize({ hasRenderedButtons, isShortsRoute, isVideoLoaded }) {
  return Boolean(isShortsRoute || (hasRenderedButtons && isVideoLoaded));
}

function createBackoff({ freeAttempts, initialDelayMs, maxDelayMs }) {
  let attempts = 0;

  return {
    nextDelay() {
      attempts += 1;
      const doublings = Math.max(0, attempts - freeAttempts);
      return Math.min(maxDelayMs, initialDelayMs * 2 ** doublings);
    },
    reset() {
      attempts = 0;
    },
  };
}

// Something on the page may undo every repair, so repeated ones slow down until
// the page has stayed quiet for a while.
function createRepairThrottle({ quietMs, ...backoffOptions }) {
  const backoff = createBackoff(backoffOptions);
  let nextRepairAt = 0;

  return {
    isWaiting: (now) => now < nextRepairAt,
    recordRepair(now) {
      if (now - nextRepairAt > quietMs) backoff.reset();
      nextRepairAt = now + backoff.nextDelay();
    },
    reset() {
      backoff.reset();
      nextRepairAt = 0;
    },
  };
}

function createPendingNavigationTracker() {
  let origin = null;

  function begin(captureOrigin) {
    if (origin) return origin;
    if (typeof captureOrigin !== "function") {
      throw new TypeError("A pending navigation origin capture function is required.");
    }

    const capturedOrigin = captureOrigin();
    if (!capturedOrigin || typeof capturedOrigin !== "object") {
      throw new TypeError("The pending navigation origin must be an object.");
    }
    origin = capturedOrigin;
    return origin;
  }

  return {
    begin,
    clear() {
      origin = null;
    },
    get: () => origin,
  };
}

export {
  createBackoff,
  createInitializationCycleRunner,
  createPendingNavigationTracker,
  createRepairThrottle,
  pendingIncompleteShortsControlsCanInitialize,
  pendingNavigationControlsAreReady,
  reactionControlsCanInitialize,
};
