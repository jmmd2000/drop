import { vi } from "vitest";

vi.mock("../logger", () => ({ logEvent: () => undefined }));
