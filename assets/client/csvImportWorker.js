import { parseCsv } from "./csvParser.js";

self.addEventListener("message", (event) => {
  try {
    self.postMessage({ rows: parseCsv(event.data) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "CSV could not be parsed" });
  }
});
