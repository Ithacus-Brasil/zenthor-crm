export class NotImplementedError extends Error {
  constructor(scope: string) {
    super(scope);
    this.name = 'NotImplementedError';
  }
}
