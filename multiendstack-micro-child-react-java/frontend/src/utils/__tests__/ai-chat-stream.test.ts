import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aiChatStream, type AiChatInput } from '../../api/ai-config';
import { http, onUnauthorized } from '../http';

const input: AiChatInput = {
  message: 'Follow-up',
  profileId: 1,
  history: [
    { role: 'user', content: 'First message' },
    { role: 'assistant', content: 'First reply' },
  ],
};

function eventStream(...chunks: string[]): Response {
  const encoder = new TextEncoder();
  return new Response(new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  }), { headers: { 'Content-Type': 'text/event-stream' } });
}

test('reads SSE frames across CRLF byte boundaries without falling back', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => eventStream(
    'data: {"type":"delta","text":"Long"}\r',
    '\n\r',
    '\ndata: {"type":"delta","text":"Cat"}\r\n\r\n',
    'data: {"type":"done","reply":"LongCat","latencyMs":5,"model":"LongCat-2.5","profileId":1}\r\n\r\n',
  ));
  const deltas: string[] = [];
  const result = await aiChatStream(input, {
    onDelta: (text) => deltas.push(text),
    onFallback: () => assert.fail('A completed stream must not retry'),
  });
  assert.deepEqual(deltas, ['Long', 'Cat']);
  assert.equal(result.reply, 'LongCat');
  assert.equal(result.model, 'LongCat-2.5');
});

test('retries an empty stream once with the same multi-turn request', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => eventStream(
    'data: {"type":"error","message":"模型未返回有效内容"}\n\n',
  ));
  const result = { reply: 'Normal reply', latencyMs: 5, model: 'LongCat-2.5', profileId: 1 };
  const normal = t.mock.method(http, 'post', async () => result);
  let fallbacks = 0;
  assert.deepEqual(await aiChatStream(input, {
    onDelta: () => assert.fail('No text came from the failed stream'),
    onFallback: () => { fallbacks += 1; },
  }), result);
  assert.equal(fallbacks, 1);
  assert.equal(normal.mock.callCount(), 1);
  assert.deepEqual(normal.mock.calls[0]?.arguments.slice(0, 2), ['/api/me/ai-chat', input]);
});

test('does not retry a forbidden stream or one that already yielded visible text', async (t) => {
  const response = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 403 }));
  const handlers = { onDelta() {}, onFallback: () => assert.fail('Unexpected fallback') };
  await assert.rejects(aiChatStream(input, handlers), { status: 403 });
  response.mock.mockImplementation(async () => eventStream(
    'data: {"type":"delta","text":"Partial"}\n\n',
    'data: {"type":"error","message":"断开"}\n\n',
  ));
  await assert.rejects(aiChatStream(input, handlers), /断开/);
});

test('clears an expired session and sends a stale-CSRF rejection through normal recovery', async (t) => {
  let expired = false;
  onUnauthorized(() => { expired = true; });
  t.after(() => onUnauthorized(() => {}));
  const response = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 401 }));
  await assert.rejects(aiChatStream(input, {
    onDelta() {},
    onFallback: () => assert.fail('An expired session must not send another chat request'),
  }), { status: 401 });
  assert.equal(expired, true);

  response.mock.mockImplementation(async () => Response.json({ message: '页面凭据已过期，请刷新重试' }, { status: 403 }));
  const normal = t.mock.method(http, 'post', async () => ({ reply: 'Recovered' }));
  assert.equal((await aiChatStream(input, { onDelta() {} })).reply, 'Recovered');
  assert.equal(normal.mock.callCount(), 1);
});
