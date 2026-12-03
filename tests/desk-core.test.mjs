import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APPS, SEED, normPath, parentPath, baseName, joinPath, leafName, safeHttpUrl, splitWords,
  snapRect, clampBox, memoryStore, createFs, renderMd, runMiniPy, calcExpr, deskUnsupported,
} from '../desk-core.js';

test('app ids are unique and the spin card is one of them', () => {
  assert.equal(new Set(APPS.map((a) => a.id)).size, APPS.length);
  assert.ok(APPS.some((a) => a.id === 'spin'));
});

test('paths stay inside the desk', () => {
  assert.equal(normPath('/a/../b'), '/b');
  assert.equal(normPath('//a//b'), '/a/b');
  assert.equal(normPath('/a/../../b'), '/b');
  assert.equal(parentPath('/notes/sphere.md'), '/notes');
  assert.equal(parentPath('/notes'), '/');
  assert.equal(baseName('/notes/sphere.md'), 'sphere.md');
  assert.equal(joinPath('/notes', 'a.md'), '/notes/a.md');
  assert.equal(joinPath('/notes', '/etc/passwd'), '/etc/passwd');
  assert.equal(leafName('../../etc/passwd'), 'passwd');
  assert.equal(leafName('my file.txt'), 'my file.txt');
  assert.throws(() => normPath('/a*b'), /character/);
  assert.throws(() => leafName('..'), /file name/);
});

test('only http(s) addresses pass', () => {
  assert.equal(safeHttpUrl('https://cavemanfocus.si/desk'), 'https://cavemanfocus.si/desk');
  assert.equal(safeHttpUrl('javascript:alert(1)'), '');
  assert.equal(safeHttpUrl('http://user:pass@example.com'), '');
  assert.equal(safeHttpUrl('not a url'), '');
});

test('splitWords keeps quoted spaces', () => {
  assert.deepEqual(splitWords('write "/notes/a file.txt" hello'), ['write', '/notes/a file.txt', 'hello']);
  assert.throws(() => splitWords('say "hi'), /quote/);
});

test('snap prefers corners, then edges, then the top', () => {
  assert.equal(snapRect(10, 10, 800, 600).kind, 'top left');
  assert.equal(snapRect(10, 100, 800, 600).kind, 'left half');
  assert.equal(snapRect(790, 300, 800, 600).kind, 'right half');
  assert.equal(snapRect(400, 5, 800, 600).kind, 'full desk');
  assert.equal(snapRect(400, 300, 800, 600), null);
  const box = clampBox({ x: -20, y: 10, w: 10, h: 9999 }, 800, 600);
  assert.equal(box.x, 0);
  assert.equal(box.y, 0);
  assert.equal(box.w, 260);
  assert.equal(box.h, 600);
  const low = clampBox({ x: 10, y: 500, w: 300, h: 200 }, 800, 600);
  assert.ok(low.y + low.h <= 600);
  assert.ok(low.x + low.w <= 800);
});

test('files create parents, remove a tree, and move', async () => {
  const fs = createFs(memoryStore());
  await fs.write('/notes/sphere.md', 'hi', 'text/markdown');
  const notes = await fs.get('/notes');
  assert.equal(notes.dir, true);
  assert.equal((await fs.get('/notes/sphere.md')).body, 'hi');
  assert.equal((await fs.list('/')).some((n) => n.path === '/notes'), true);
  await fs.mkdir('/scripts');
  await fs.write('/scripts/hello.py', 'print(1)\n', 'text/x-python');
  await fs.move('/scripts/hello.py', '/scripts/hi.py');
  assert.equal(await fs.get('/scripts/hello.py'), null);
  assert.equal((await fs.get('/scripts/hi.py')).body, 'print(1)\n');
  await fs.remove('/scripts');
  assert.equal(await fs.get('/scripts/hi.py'), null);
  await assert.rejects(() => fs.write('/notes', 'x'), /folder/);
  await assert.rejects(() => fs.remove('/'), /stays/);
});

test('markdown cannot inject HTML', () => {
  const html = renderMd('# Hi\n\n<script>alert(1)</script>\n\n- **bold** and *em*\n\n[site](https://cavemanfocus.si)\n\n[bad](javascript:alert(1))');
  assert.equal(html.includes('<script>'), false);
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('<h3>Hi</h3>'));
  assert.ok(html.includes('<strong>bold</strong>'));
  assert.ok(html.includes('href="https://cavemanfocus.si"'));
  assert.equal(html.includes('href="javascript:'), false);
});

test('desk Python runs the seeded hello script', () => {
  const hello = SEED.find((n) => n.path === '/scripts/hello.py').body;
  assert.equal(runMiniPy(hello), [
    'Caveman Focus desk',
    'The sphere and this script stay on your machine.',
    '1 1',
    '2 4',
    '3 9',
    '4 16',
    '5 25',
    '',
  ].join('\n'));
});

test('desk Python covers the small language and refuses the rest', () => {
  assert.equal(runMiniPy('n = 1 + 2 * 3\nprint(n)\nprint(-2 ** 2)\nprint(2 ** 3 ** 2)\n').trim(), '7\n-4\n512');
  assert.equal(runMiniPy('print(1 < 2 < 3)\nprint(1 == True)\nprint([1, 2][-1])\nprint(len("ab"))\n').trim(), 'True\nTrue\n2\n2');
  assert.equal(runMiniPy('print("a" * 3)\nif 0:\n    print("no")\nelse:\n    print("yes")\n').trim(), 'aaa\nyes');
  assert.equal(runMiniPy('print((-5) % 3)\nprint(5 % -3)\n').trim(), '1\n-1');
  assert.equal(runMiniPy('# just a note\n').trim(), '');
  assert.throws(() => runMiniPy('print(z)\n'), /not defined/);
  assert.throws(() => runMiniPy('print(1/0)\n'), /division by zero/);
  assert.equal(deskUnsupported('import is not in desk Python'), true);
  assert.equal(deskUnsupported("name 'z' is not defined (line 1)"), false);
  assert.equal(calcExpr('2 ** 3 + 1'), '9');
  assert.throws(() => calcExpr('alert(1)'), /numbers/);
});

test('unsupported import is detected from the real error', () => {
  assert.throws(() => runMiniPy('import math\n'), (e) => deskUnsupported(e.message));
  assert.throws(() => runMiniPy('print(open("x"))\n'), (e) => deskUnsupported(e.message));
});
