// Hand-off between pages: set `launch.next` then navigate to #play.
export const launch = { next: null };
export function goPlay(config) {
  launch.next = config;
  if (location.hash === '#play') window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = '#play';
}
