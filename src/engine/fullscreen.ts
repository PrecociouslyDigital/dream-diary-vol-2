type Keyboard = { lock(codes: string[]): Promise<void> }
const { keyboard } = navigator as { keyboard?: Keyboard }

/** Goes full screen. Where the browser allows it, Esc only pauses, and holding Esc leaves full screen. */
export const fillScreen = async () => {
  await document.documentElement.requestFullscreen({ keyboardLock: 'browser' })
  // Chromium needs this older call, which rejects inside a frame such as itch.io's.
  // Locking W and Ctrl stops Ctrl+W closing the tab, as Ctrl is the run key in full screen.
  if (window === window.top) await keyboard?.lock(['KeyW', 'ControlLeft', 'Escape'])
}
