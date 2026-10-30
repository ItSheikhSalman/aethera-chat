// Conversation names, content, keys and transport details never enter logs.
const ignore = () => {};
export const privacyLog = Object.freeze({ log: ignore, warn: ignore, error: ignore });
