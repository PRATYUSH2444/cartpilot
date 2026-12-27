/**
 * In-memory per-browser-load startup splash state.
 * Plays cleanly once on initial app entry / browser refresh while
 * never repeating during in-app route or tab navigation.
 */
let startupSplashCompleted = false;

export function hasCompletedStartupSplash(): boolean {
  return startupSplashCompleted;
}

export function markStartupSplashCompleted(): void {
  startupSplashCompleted = true;
}
