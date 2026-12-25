import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTextChunks, CHUNK_OVERLAP, CHUNK_SIZE } from '../chunk.ts';
import { extractHtml } from '../extraction.ts';
import { sha256Hex } from '../hash.ts';
import { parseRobots } from '../robots.ts';
import { buildHttpRequest, parseHttpResponse } from '../pinned-http.ts';
import { isBlockedIpAddress, resolvePublicAddresses } from '../safe-fetch.ts';
import { validateCanonicalPathInput } from '../validation.ts';

test('canonical path validator accepts approved shapes and rejects unsafe input', () => {
  assert.deepEqual(validateCanonicalPathInput('/'), { ok: true, path: '/' });
  assert.deepEqual(validateCanonicalPathInput('/product/overview'), { ok: true, path: '/product/overview' });
  assert.deepEqual(validateCanonicalPathInput('https://www.bis.gov.in/product/overview-2'), {
    ok: true,
    path: '/product/overview-2',
  });
  assert.deepEqual(validateCanonicalPathInput('/product/overview/'), {
    ok: true,
    path: '/product/overview/',
  });
  assert.deepEqual(validateCanonicalPathInput('https://www.bis.gov.in/product/overview/'), {
    ok: true,
    path: '/product/overview/',
  });

  const rejected = [
    'https://standards.bis.gov.in/product',
    'http://www.bis.gov.in/product',
    'https://www.bis.gov.in/product?x=1',
    'https://www.bis.gov.in/product#top',
    '/product/%2e%2e/admin',
    '/product/a%2fb',
    '/product/%252e%252e/',
    '/product/./x',
    '/product//x',
    '/product//',
    '/product/./',
    '/product/../',
    '//',
    '/files/report.pdf',
    '/product\\x',
    'https://www.bis.gov.in.evil.test/product',
  ];
  for (const input of rejected) {
    assert.equal(validateCanonicalPathInput(input).ok, false, input);
  }
});

test('private, loopback, link-local and reserved IP addresses are blocked', () => {
  const blocked = [
    '0.0.0.0',
    '10.0.0.1',
    '10.255.255.255',
    '100.64.0.1',
    '127.0.0.1',
    '169.254.169.254',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '198.18.0.1',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    'fc00::1',
    'fd12:3456::1',
    'fe80::1',
    'ff02::1',
    '2001:db8::1',
    '::ffff:127.0.0.1',
    '::ffff:10.0.0.1',
    '64:ff9b::192.168.1.1',
    'not-an-ip',
    '',
  ];
  for (const address of blocked) {
    assert.equal(isBlockedIpAddress(address), true, address);
  }

  const allowed = ['8.8.8.8', '93.184.216.34', '104.16.1.1', '2606:4700:4700::1111', '2001:4860:4860::8888'];
  for (const address of allowed) {
    assert.equal(isBlockedIpAddress(address), false, address);
  }
});

test('DNS validation rejects blocked addresses and prefers a validated IPv4 address for pinning', async () => {
  await assert.rejects(
    () => resolvePublicAddresses('www.bis.gov.in', async () => ['93.184.216.34', '10.0.0.5']),
    /private or reserved/,
  );
  const resolved = await resolvePublicAddresses('www.bis.gov.in', async () => [
    '2606:4700:4700::1111',
    '93.184.216.34',
  ]);
  assert.deepEqual(resolved, ['2606:4700:4700::1111', '93.184.216.34']);
});

test('pinned HTTP parsing handles content length, chunked bodies and size caps', async () => {
  const request = buildHttpRequest('www.bis.gov.in', '/product/overview/', {
    'User-Agent': 'BISSmartAssistBot/1.0',
    'Accept-Encoding': 'identity',
  });
  const requestText = new TextDecoder().decode(request);
  assert.equal(requestText.startsWith('GET /product/overview/ HTTP/1.1\r\n'), true);
  assert.equal(requestText.includes('Host: www.bis.gov.in\r\n'), true);
  assert.equal(requestText.includes('Connection: close\r\n'), true);

  const languageRequest = buildHttpRequest('www.bis.gov.in', '/robots.txt?lang=hi', {
    'User-Agent': 'BISSmartAssistBot/1.0',
  });
  assert.equal(
    new TextDecoder().decode(languageRequest).startsWith('GET /robots.txt?lang=hi HTTP/1.1\r\n'),
    true,
  );
  for (const badPath of ['/robots.txt?lang=HI', '/robots.txt?lang=hi&x=1', '/robots.txt?foo=bar']) {
    assert.throws(() => buildHttpRequest('www.bis.gov.in', badPath, {}), /not valid/, badPath);
  }

  const encoder = new TextEncoder();
  const plain = parseHttpResponse(
    encoder.encode('HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: 5\r\n\r\nhello'),
    16,
  );
  assert.equal(plain.status, 200);
  assert.equal(plain.headers['content-type'], 'text/html');
  assert.equal(new TextDecoder().decode(plain.body), 'hello');

  const chunked = parseHttpResponse(
    encoder.encode(
      'HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nTransfer-Encoding: chunked\r\n\r\n' +
        '5\r\nhello\r\n6;ext=1\r\n world\r\n0\r\n\r\n',
    ),
    32,
  );
  assert.equal(new TextDecoder().decode(chunked.body), 'hello world');

  assert.throws(
    () =>
      parseHttpResponse(
        encoder.encode('HTTP/1.1 200 OK\r\nContent-Encoding: gzip\r\nContent-Length: 1\r\n\r\nx'),
        16,
      ),
    /unsupported content encoding/,
  );
  assert.throws(
    () =>
      parseHttpResponse(
        encoder.encode('HTTP/1.1 200 OK\r\nContent-Length: 20\r\n\r\n01234567890123456789'),
        10,
      ),
    /size limit/,
  );
});

test('robots.txt parser honors rules, crawl delay and specific user agents', () => {
  const policy = parseRobots(
    [
      'User-agent: *',
      'Disallow: /private',
      'Allow: /private/public',
      'Crawl-delay: 2',
      '',
      'User-agent: BISSmartAssistBot',
      'Disallow: /bot-only',
    ].join('\n'),
    'BISSmartAssistBot/1.0 (+https://preview.example.test)',
  );
  // A matching specific user-agent group replaces the wildcard group rules.
  assert.equal(policy.isAllowed('/product/overview'), true);
  assert.equal(policy.isAllowed('/private/page'), true);
  assert.equal(policy.isAllowed('/private/public/page'), true);
  assert.equal(policy.isAllowed('/bot-only/page'), false);
  assert.equal(policy.crawlDelayMs, null);

  const wildcard = parseRobots('User-agent: *\nDisallow: /private\nAllow: /private/public\nCrawl-delay: 1.5\n', 'OtherBot/1.0');
  assert.equal(wildcard.isAllowed('/private/page'), false);
  assert.equal(wildcard.isAllowed('/private/public/page'), true);
  assert.equal(wildcard.isAllowed('/product'), true);
  assert.equal(wildcard.crawlDelayMs, 1500);

  const wildcardRule = parseRobots('User-agent: *\nDisallow: /*.json$\n', 'BISSmartAssistBot/1.0');
  assert.equal(wildcardRule.isAllowed('/data/page.json'), false);
  assert.equal(wildcardRule.isAllowed('/data/page.json/extra'), true);
  assert.equal(wildcardRule.isAllowed('/data/page.html'), true);
});

test('HTML extraction keeps title and main text and removes boilerplate', () => {
  const html = `<!doctype html>
    <html>
      <head>
        <title>  BIS &amp; Product Overview  </title>
        <style>body { color: red; }</style>
        <script>window.secret = 'script text';</script>
      </head>
      <body>
        <header>Site header link</header>
        <nav>Main navigation <a href="/x">Link</a></nav>
        <main>
          <h1>Product Overview</h1>
          <p>First paragraph with &nbsp; spacing &amp; entities.</p>
          <p>Second paragraph &lt;safe&gt;.</p>
        </main>
        <footer>Footer copyright text</footer>
        <form><input value="form text"><button>Submit button</button></form>
      </body>
    </html>`;

  const result = extractHtml(html);
  assert.equal(result.title, 'BIS & Product Overview');
  assert.equal(result.text.includes('Site header link'), false);
  assert.equal(result.text.includes('Main navigation'), false);
  assert.equal(result.text.includes('Footer copyright text'), false);
  assert.equal(result.text.includes('script text'), false);
  assert.equal(result.text.includes('Submit button'), false);
  assert.equal(result.text.includes('Product Overview'), true);
  assert.equal(result.text.includes('First paragraph with spacing & entities.'), true);
  assert.equal(result.text.includes('Second paragraph <safe>.'), true);
  assert.equal(result.text.split('\n').length >= 3, true);
});

test('HTML extraction falls back to h1 when title is missing', () => {
  const result = extractHtml('<html><body><h1>Fallback Title</h1><p>Body text here.</p></body></html>');
  assert.equal(result.title, 'Fallback Title');
  assert.equal(result.text.includes('Body text here.'), true);
});

test('HTML extraction removes class-marked menus, breadcrumbs, share bars, and updated stamps', () => {
  const html = `
    <html><body>
      <div class="header"><a class="iconlist">☰</a>Site header</div>
      <div class="covidlist"><div class="topnavlist">Home Menu Item</div></div>
      <section class="what_we_area"><div class="sidehoverbar">Share on Facebook</div></section>
      <section class="about_us_area">
        <div class="col-md-4"><ul class="accordion-menu"><li class="menu-item">Sidebar Link</li></ul></div>
        <div class="who_we_area">
          <div class="fbc fbc-page">Home / The Bureau / About BIS</div>
          <h1>About BIS</h1>
          <div class="st"><p>BIS is the National Standard Body of India.</p></div>
          <p class="post-modified-info">Last Updated on February 5, 2026</p>
          <span style="visibility: hidden">overview</span>
        </div>
      </section>
      <div class="footer"><div class="footer_row">Footer text</div></div>
      <div class="pause-play-container"><span>Pause</span><span>Play</span></div>
    </body></html>`;

  const result = extractHtml(html);
  assert.equal(result.text.includes('Site header'), false);
  assert.equal(result.text.includes('Home Menu Item'), false);
  assert.equal(result.text.includes('Share on Facebook'), false);
  assert.equal(result.text.includes('Sidebar Link'), false);
  assert.equal(result.text.includes('Home / The Bureau / About BIS'), false);
  assert.equal(result.text.includes('Last Updated on February 5, 2026'), false);
  assert.equal(result.text.includes('Footer text'), false);
  assert.equal(result.text.includes('Pause'), false);
  assert.equal(result.text.includes('overview'), false);
  assert.equal(result.text.includes('About BIS'), true);
  assert.equal(result.text.includes('BIS is the National Standard Body of India.'), true);
});

test('chunking uses about 1000 characters with 200 characters of overlap', async () => {
  const source = Array.from({ length: 2500 }, (_, index) => String.fromCharCode(97 + (index % 26))).join('');
  const chunks = await buildTextChunks(source, 'Chunk Title');
  assert.equal(CHUNK_SIZE, 1000);
  assert.equal(CHUNK_OVERLAP, 200);
  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].chunk_index, 0);
  assert.equal(chunks[0].content.length, 1000);
  assert.equal(chunks[1].content.length, 1000);
  assert.equal(chunks[2].content.length, 900);
  assert.equal(chunks[0].content.slice(-200), chunks[1].content.slice(0, 200));
  assert.equal(chunks[1].content.slice(-200), chunks[2].content.slice(0, 200));
  assert.equal(chunks[0].char_count, chunks[0].content.length);
  assert.equal(chunks[0].heading_path, 'Chunk Title');
  assert.equal(chunks[0].content_sha256, await sha256Hex(chunks[0].content));
  assert.equal(chunks[0].content_sha256.length, 64);

  const short = await buildTextChunks('Short page text.', 'Title');
  assert.equal(short.length, 1);
  assert.equal(short[0].content, 'Short page text.');
});
