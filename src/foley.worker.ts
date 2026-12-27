import { renderJob } from './foley';

// Renders the sound material off the main thread, so the ride never stutters.
const port = self as unknown as Worker;
port.onmessage = (e: MessageEvent<string>) => {
  const key = e.data, data = renderJob(key);
  port.postMessage({ key, data }, [data.buffer as ArrayBuffer]);
};
