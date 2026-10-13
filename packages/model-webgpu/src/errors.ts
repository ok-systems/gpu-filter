/** A stable error code lets the public API report GPU failures accurately. */
export class WebGpuError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = "WebGpuError";
  }
}
