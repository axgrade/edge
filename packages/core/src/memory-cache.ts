import { type RepresentationCache } from './ports.js';

export class MemoryRepresentationCache implements RepresentationCache {
  private readonly entries = new Map<string, string>();
  private readonly encoder = new TextEncoder();
  private bytes = 0;

  constructor(private readonly maxBytes: number) {}

  get(key: string): Promise<string | undefined> {
    const markdown = this.entries.get(key);

    // Order: re-inserting moves the key to the most recently used end of the Map.
    if (markdown !== undefined) {
      this.entries.delete(key);
      this.entries.set(key, markdown);
    }

    return Promise.resolve(markdown);
  }

  put(key: string, markdown: string): Promise<void> {
    this.remove(key);

    if (this.sizeOf(key, markdown) <= this.maxBytes) {
      this.entries.set(key, markdown);
      this.bytes += this.sizeOf(key, markdown);
    }

    for (const [oldest] of this.entries) {
      if (this.bytes <= this.maxBytes) {
        break;
      }

      this.remove(oldest);
    }

    return Promise.resolve();
  }

  private remove(key: string): void {
    const markdown = this.entries.get(key);

    if (markdown !== undefined) {
      this.entries.delete(key);
      this.bytes -= this.sizeOf(key, markdown);
    }
  }

  private sizeOf(key: string, markdown: string): number {
    return this.encoder.encode(key + markdown).byteLength;
  }
}
