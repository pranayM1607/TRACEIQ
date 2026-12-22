import assert from 'node:assert/strict';
import { streamAssistantQuery, type LiveScreenContext } from '../src/services/assistantApiClient';
import type { ArchitectureModel } from '../src/types/architecture';

function makeContext(): LiveScreenContext {
  const model: ArchitectureModel = {
    systemName: 'Phase8TestSystem',
    entities: [],
    relationships: [],
    metadata: {},
  };
  return {
    currentRoute: 'overview',
    model,
    selectedEntity: null,
  };
}

function makeSseReadableStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let index = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (index < chunks.length) {
        controller.enqueue(encoder.encode(chunks[index]));
        index += 1;
      } else {
        controller.close();
      }
    },
  });
}

async function testC09FrontendHeartbeatIgnoredAndTerminalCompatibility() {
  const originalFetch = globalThis.fetch;
  try {
    // 1. Standard `done` terminal event interleaved with `: heartbeat\n\n` comments (even split across TCP chunks)
    globalThis.fetch = (async () =>
      new Response(
        makeSseReadableStream([
          ': heart',
          'beat\n\n',
          'data: {"type":"start","provider":"groq","masked_key":"...c09"}\n\n',
          ': heartbeat\n\n',
          'data: {"type":"chunk","delta":"Hello "}\n\n',
          ': heartbeat\n\n',
          'data: {"type":"chunk","delta":"TraceIQ"}\n\n',
          'data: {"type":"done","provider":"groq","masked_key":"...c09"}\n\n',
        ]),
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
      )) as typeof fetch;

    const deltas: string[] = [];
    const errors: string[] = [];
    let doneCount = 0;
    let startedProvider = '';
    let doneProvider = '';

    await streamAssistantQuery('What is happening?', makeContext(), 'sess-c09', {
      onStart: (prov) => {
        startedProvider = prov;
      },
      onChunk: (d) => deltas.push(d),
      onError: (msg) => errors.push(msg),
      onDone: (prov) => {
        doneCount += 1;
        doneProvider = prov || '';
      },
    });

    assert.equal(startedProvider, 'groq');
    assert.equal(deltas.join(''), 'Hello TraceIQ');
    assert.deepEqual(errors, []);
    assert.equal(doneCount, 1);
    assert.equal(doneProvider, 'groq');

    // 2. Legacy `"end"` terminal event backward compatibility
    globalThis.fetch = (async () =>
      new Response(
        makeSseReadableStream([
          ': heartbeat\n\n',
          'data: {"type":"start","provider":"system","masked_key":"local"}\n\n',
          'data: {"type":"chunk","delta":"Hi!"}\n\n',
          'data: {"type":"end","provider":"system","masked_key":"local"}\n\n',
        ]),
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
      )) as typeof fetch;

    const legacyDeltas: string[] = [];
    const legacyErrors: string[] = [];
    let legacyDoneCount = 0;

    await streamAssistantQuery('hi', makeContext(), 'sess-c09-end', {
      onChunk: (d) => legacyDeltas.push(d),
      onError: (msg) => legacyErrors.push(msg),
      onDone: () => {
        legacyDoneCount += 1;
      },
    });

    assert.equal(legacyDeltas.join(''), 'Hi!');
    assert.deepEqual(legacyErrors, []);
    assert.equal(legacyDoneCount, 1);

    console.log('[PASS] C-09: Frontend SSE parser ignores : heartbeat comments & supports done/end');
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function testC10FrontendAbortSignalStopsCleanlyWithoutError() {
  const originalFetch = globalThis.fetch;
  try {
    // 1. Pre-aborted signal returns immediately without invoking fetch or onError
    const preAborted = new AbortController();
    preAborted.abort();

    let fetchCalled = false;
    globalThis.fetch = (async () => {
      fetchCalled = true;
      throw new Error('fetch should not execute when already aborted');
    }) as typeof fetch;

    const preErrors: string[] = [];
    let preAborts = 0;
    await streamAssistantQuery(
      'pre-abort',
      makeContext(),
      'sess-c10-pre',
      {
        onChunk: () => {},
        onError: (m) => preErrors.push(m),
        onDone: () => {},
        onAbort: () => {
          preAborts += 1;
        },
      },
      preAborted.signal
    );
    assert.equal(fetchCalled, false);
    assert.deepEqual(preErrors, []);
    assert.equal(preAborts, 1);

    // 2. Abort mid-stream while reader.read() is blocked waiting on second chunk
    const midController = new AbortController();
    let readerCancelled = false;
    let passedSignalToFetch: AbortSignal | undefined;

    const blockingStream = new ReadableStream<Uint8Array>({
      async start(controller) {
        controller.enqueue(
          new TextEncoder().encode('data: {"type":"chunk","delta":"Partial "}\n\n')
        );
      },
      cancel() {
        readerCancelled = true;
      },
    });

    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      passedSignalToFetch = init?.signal;
      return new Response(blockingStream, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }) as typeof fetch;

    const midErrors: string[] = [];
    const midDeltas: string[] = [];
    let midDoneCount = 0;
    let midAborts = 0;

    setTimeout(() => {
      midController.abort();
    }, 25);

    await streamAssistantQuery(
      'mid-abort',
      makeContext(),
      'sess-c10-mid',
      {
        onChunk: (d) => midDeltas.push(d),
        onError: (m) => midErrors.push(m),
        onDone: () => {
          midDoneCount += 1;
        },
        onAbort: () => {
          midAborts += 1;
        },
      },
      midController.signal
    );

    assert.equal(passedSignalToFetch, midController.signal);
    assert.equal(readerCancelled, true);
    assert.deepEqual(midDeltas, ['Partial ']);
    assert.deepEqual(midErrors, []);
    assert.equal(midDoneCount, 0);
    assert.equal(midAborts, 1);

    // 3. Abort during fetch() rejection (AbortError) triggers onAbort, never onError
    const fetchController = new AbortController();
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      return await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const abortErr = new Error('The operation was aborted.');
          abortErr.name = 'AbortError';
          reject(abortErr);
        });
      });
    }) as typeof fetch;

    const fetchErrors: string[] = [];
    let fetchAborts = 0;
    setTimeout(() => fetchController.abort(), 15);

    await streamAssistantQuery(
      'fetch-abort',
      makeContext(),
      'sess-c10-fetch',
      {
        onChunk: () => {},
        onError: (m) => fetchErrors.push(m),
        onDone: () => {},
        onAbort: () => {
          fetchAborts += 1;
        },
      },
      fetchController.signal
    );

    assert.deepEqual(fetchErrors, []);
    assert.equal(fetchAborts, 1);

    console.log('[PASS] C-10: Frontend AbortSignal cancels fetch/reader cleanly without onError');
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function testUnexpectedEofAndEmptyStream() {
  const originalFetch = globalThis.fetch;
  try {
    // 1. Unexpected EOF after partial chunks (no `done` or `end` event) -> calls onError, never onDone
    globalThis.fetch = (async () =>
      new Response(
        makeSseReadableStream([
          'data: {"type":"start","provider":"groq","masked_key":"...eof"}\n\n',
          ': heartbeat\n\n',
          'data: {"type":"chunk","delta":"Partial answer "}\n\n',
        ]),
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
      )) as typeof fetch;

    const partialDeltas: string[] = [];
    const partialErrors: string[] = [];
    let partialDoneCount = 0;
    let partialAbortCount = 0;

    await streamAssistantQuery('Partial EOF test', makeContext(), 'sess-eof-partial', {
      onChunk: (d) => partialDeltas.push(d),
      onError: (msg) => partialErrors.push(msg),
      onDone: () => {
        partialDoneCount += 1;
      },
      onAbort: () => {
        partialAbortCount += 1;
      },
    });

    assert.equal(partialDeltas.join(''), 'Partial answer ');
    assert.equal(partialDoneCount, 0);
    assert.equal(partialAbortCount, 0);
    assert.equal(partialErrors.length, 1);
    assert.match(partialErrors[0], /unexpectedly|completion|terminal/i);

    // 2. Empty stream without a terminal event -> calls onError, never onDone
    globalThis.fetch = (async () =>
      new Response(makeSseReadableStream([]), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      })) as typeof fetch;

    const emptyErrors: string[] = [];
    let emptyDoneCount = 0;
    let emptyAbortCount = 0;

    await streamAssistantQuery('Empty EOF test', makeContext(), 'sess-eof-empty', {
      onChunk: () => {},
      onError: (msg) => emptyErrors.push(msg),
      onDone: () => {
        emptyDoneCount += 1;
      },
      onAbort: () => {
        emptyAbortCount += 1;
      },
    });

    assert.equal(emptyDoneCount, 0);
    assert.equal(emptyAbortCount, 0);
    assert.equal(emptyErrors.length, 1);
    assert.match(emptyErrors[0], /unexpectedly|completion|terminal/i);

    console.log('[PASS] EOF-01/02: Unexpected EOF after partial chunks & empty stream reject incomplete EOF without calling onDone');
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function main() {
  await testC09FrontendHeartbeatIgnoredAndTerminalCompatibility();
  await testC10FrontendAbortSignalStopsCleanlyWithoutError();
  await testUnexpectedEofAndEmptyStream();
  console.log('ALL FRONTEND SSE TESTS (C-09, C-10, Unexpected EOF) PASSED.');
}

main().catch((err) => {
  console.error('Frontend SSE tests FAILED:', err);
  process.exit(1);
});
