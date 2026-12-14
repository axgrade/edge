export class OriginForwarder {
  private isCalled = false;

  constructor(private readonly forward: typeof fetch) {}

  readonly send = (request: Request): Promise<Response> => {
    this.isCalled = true;

    return this.forward(request);
  };

  wasCalled(): boolean {
    return this.isCalled;
  }
}
