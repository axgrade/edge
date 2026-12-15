export function cappedBody(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): ReadableStream<Uint8Array> | null {
  let bytes = 0;

  const cap = new TransformStream<Uint8Array, Uint8Array>({
    transform: (chunk, controller) => {
      bytes += chunk.byteLength;

      if (bytes > maxBytes) {
        controller.error(new RangeError());

        return;
      }

      controller.enqueue(chunk);
    },
  });

  return body?.pipeThrough(cap) ?? null;
}
