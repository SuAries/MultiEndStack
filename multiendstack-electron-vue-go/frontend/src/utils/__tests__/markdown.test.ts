import test from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown } from '@/utils/markdown.ts';

test('renderMarkdown formats headings, emphasis, lists, code, and safe links', () => {
  const input = [
    '# 标题一',
    '',
    '这是 **加粗**、*斜体*、~~删除线~~ 与 `inline()`，以及 [官网](https://example.com/docs)。',
    '',
    '- 第一项',
    '- 第二项',
    '',
    '1. 步骤一',
    '2. 步骤二',
    '',
    '> 引用提示',
    '',
    '```ts',
    'const x = 1 < 2 && 3 > 1;',
    '```',
  ].join('\n');

  const html = renderMarkdown(input);
  assert.match(html, /<h3>标题一<\/h3>/);
  assert.match(html, /<strong>加粗<\/strong>/);
  assert.match(html, /<em>斜体<\/em>/);
  assert.match(html, /<del>删除线<\/del>/);
  assert.match(html, /<code>inline\(\)<\/code>/);
  assert.match(html, /<a href="https:\/\/example\.com\/docs" target="_blank" rel="noopener noreferrer">官网<\/a>/);
  assert.match(html, /<ul><li>第一项<\/li><li>第二项<\/li><\/ul>/);
  assert.match(html, /<ol><li>步骤一<\/li><li>步骤二<\/li><\/ol>/);
  assert.match(html, /<blockquote><p>引用提示<\/p><\/blockquote>/);
  assert.match(html, /<pre><code class="language-ts">const x = 1 &lt; 2 &amp;&amp; 3 &gt; 1;<\/code><\/pre>/);
});

test('renderMarkdown escapes raw HTML and strips unsafe link protocols', () => {
  const payload = [
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1) />',
    '[点我](javascript:alert(1))',
    '[数据](data:text/html,<script>alert(1)</script>)',
    '[协议相对](//evil.example/xss)',
  ].join('\n\n');

  const html = renderMarkdown(payload);
  assert.equal(html.includes('<script>'), false);
  assert.equal(html.includes('<img'), false);
  assert.equal(html.includes('href="javascript:'), false);
  assert.equal(html.includes('href="data:'), false);
  assert.equal(html.includes('href="//evil.example'), false);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /点我 \(javascript:alert\(1\)\)/);
});
