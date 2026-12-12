// Web and file addresses are never read out (#272): a link is said as its name, a bare address or path is left out,
// whatever the chunking, while the bubble still shows the reply as it was. Ordinary text is left alone. Run: npm test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const { speakable, SpeechText } = await import('../speech.mjs');
const { EchoFilter, ReplyStream } = await import('../reply.mjs');

// The reply from the report: a link on an ordinary line, with brackets in its name and %20 all through its address.
const REPORT = "Here's the script you asked for: [Script (revised).txt](file:///Users/me/Documents/02%20Aviation%20&%20Civil%20Air%20Patrol/Scripts/Script%20(revised).txt). Want me to read it through with you?";
assert.equal(speakable(REPORT), "Here's the script you asked for: Script (revised).txt. Want me to read it through with you?");

// A link is said as its name: any kind of address, brackets in the address, a title, an image, spaces a model left in.
assert.equal(speakable('There is a good summary on [Wikipedia](https://en.wikipedia.org/wiki/Cessna_172_(aircraft)) if you want it.'), 'There is a good summary on Wikipedia if you want it.');
assert.equal(speakable('The log is [here](file:///Users/me/Documents/Flight%20Log%20(2026).xlsx).'), 'The log is here.');
assert.equal(speakable('See [the guide](https://x.com/guide "The guide") first.'), 'See the guide first.');
assert.equal(speakable('Here it is: ![the chart](https://x.com/chart.png) as asked.'), 'Here it is: the chart as asked.');
assert.equal(speakable('Email [me](mailto:me@example.com), jump to [setup](#setup) or open [notes](notes.md).'), 'Email me, jump to setup or open notes.');
assert.equal(speakable('Open [the brief](file:///Users/me/My Docs/brief v2.pdf) and [the map](<file:///Users/me/My Docs/map.png>).'), 'Open the brief and the map.');
assert.equal(speakable('See [https://example.com/a](https://example.com/a).'), 'See.', 'a name that is an address goes too');
// Several links in one reply, web and file.
assert.equal(
  speakable('The forecast is on [the NWS page](https://forecast.weather.gov/MapClick.php?lat=21.3&lon=-157.8), your list is [here](file:///Users/me/Desktop/packing%20list.md) and [this](https://a.co/x) too.'),
  'The forecast is on the NWS page, your list is here and this too.',
);

// A bare address is left out, and its sentence's full stop or bracket stays.
assert.equal(speakable('I saved it to file:///Users/me/Documents/Flight%20log.xlsx.'), 'I saved it to.');
assert.equal(speakable('The full schedule is at https://www.capmembers.com/events/2026/winter-encampment'), 'The full schedule is at');
assert.equal(speakable('Is it https://example.com/a?b=1&c=2?'), 'Is it?');
assert.equal(speakable('More on that (see https://en.wikipedia.org/wiki/Cessna_172_(aircraft)) later.'), 'More on that (see) later.');
assert.equal(speakable('Go to <https://example.com/start>, then sign in.'), 'Go to, then sign in.');
assert.equal(speakable('Or try www.example.com today.'), 'Or try today.');
// Paths from a home or system folder or a drive go too: %20, ~ in names, spaces in folder and file names, bold or code.
assert.equal(speakable('A copy is in /Users/me/Library/Mobile%20Documents/com~apple~CloudDocs/notes.txt, both up to date.'), 'A copy is in, both up to date.');
assert.equal(speakable('It is in ~/Documents/02 Aviation/notes.txt now.'), 'It is in now.');
assert.equal(speakable('It is ~/Documents/02 Aviation & Civil Air Patrol/Script (revised).txt.'), 'It is.');
assert.equal(speakable('Look in ~/Documents/02 Aviation & Civil Air Patrol/Scripts, next to the log.'), 'Look in, next to the log.');
assert.equal(speakable('The sheet is ~/Documents/02 Aviation/Saturday sortie/Weight and balance.xlsx for Saturday.'), 'The sheet is for Saturday.');
assert.equal(speakable('Saved to C:\\Users\\Tim\\My Documents\\notes.txt.'), 'Saved to.');
assert.equal(speakable('Open file:///Users/me/02 Aviation/Script.txt now.'), 'Open now.');
assert.equal(speakable('It is in **~/Documents/notes.txt** now.'), 'It is in now.');
assert.equal(speakable('Logs are in /var/log/system.log as usual.'), 'Logs are in as usual.');
// The words after a path stay when they carry the sentence on.
assert.equal(speakable('Check ~/Desktop and/or your iCloud.'), 'Check and/or your iCloud.');
assert.equal(speakable('Saved to ~/Desktop as report.pdf.'), 'Saved to as report.pdf.');
assert.equal(speakable('Your file is at ~/Downloads now, open it.'), 'Your file is at now, open it.');
assert.equal(speakable('I put ~/notes.txt and ~/todo.txt there.'), 'I put and there.');

// Text with no addresses is said exactly as it was: slashes, dates, fractions, brackets, times, prices, a lone "~".
for (const s of [
  'Bring your logbook and/or your medical, and arrive by 12/14 at 7:30.',
  'The checkride is on 12/14/2026, or 2026/12/14 if you write dates that way.',
  'About 3/4 of the class signed up, so 1/2 an hour early is wise.',
  'It runs 24/7 for $5/month, at up to 60 km/h, w/o a break.',
  'The C: drive is full, and grade A: done.',
  'If a < b and c > d, the answer is ~5 minutes (roughly).',
  'Version 3.5 is out. It costs $4.99 now!',
  'Mr. Smith said yes; Dr. Jones said no. Which one do you want?',
  "It's 18 degrees and sunny in Paris.",
  '[warm] Here you go, take your time.',
]) assert.equal(speakable(s), s, s);

// The spoken path for a reply (sidekick.mjs): text → EchoFilter → ReplyStream → shown and → SpeechText → said.
// The bubble shows the reply as it came; the voice says each sentence without its address, whatever the chunking.
const speak = (text, n, opts) => {
  const said = []; let shown = '';
  const spoken = new SpeechText((t) => said.push(t), opts);
  const echo = new EchoFilter();
  const reply = new ReplyStream((ev) => { if (ev.type === 'text') { spoken.push(ev.text); shown += ev.text; } });
  for (let k = 0; k < text.length; k += n) reply.push(echo.push(text.slice(k, k + n)));
  reply.push(echo.flush()); reply.endTurn(); spoken.flush();
  reply.finish(); spoken.flush();
  return { said, shown };
};
const ADDRESSY = /file:|https?:|www\.|%20|\/Users|~\/|\]\(|\)\(/i;
for (const n of [1, 2, 3, 5, 8, 13, 1000]) {
  const at = `chunk ${n}`;
  for (const [text, expected] of [
    ['Open ~/Desktop before reviewing report.pdf today.', 'Open before reviewing report.pdf today.'],
    ['Open ~/Documents before checking ~/Downloads today.', 'Open before checking today.'],
    ['Compare ~/Desktop versus https://example.org today.', 'Compare versus today.'],
    ['Try file://server/share/My Files/log.txt before opening <file://nas/share/a%20b.txt> again.', 'Try before opening again.'],
    ['Check ~/Desktop every 3/4 hour until 12/14/2026.', 'Check every 3/4 hour until 12/14/2026.'],
  ]) {
    for (const early of [true, false]) {
      const { shown, said } = speak(text, n, { early });
      assert.equal(shown, text, at);
      assert.equal(said.join(' '), expected, at);
    }
  }
  let r = speak(REPORT, n);
  assert.equal(r.shown, REPORT, `${at}: the bubble is unchanged`);
  assert.deepEqual(r.said, ["Here's the script you asked for: Script (revised).txt.", 'Want me to read it through with you?'], at);
  // A link on its own line is said as its name, between the lines around it.
  const own = 'I found the briefing notes.\n[Briefing notes.pdf](file:///Users/me/Documents/02%20Aviation/Briefing%20notes.pdf)\nShall I open them?';
  r = speak(own, n);
  assert.equal(r.shown, own, at);
  assert.deepEqual(r.said, ['I found the briefing notes.', 'Briefing notes.pdf', 'Shall I open them?'], at);
  // A full stop or comma inside a link's name doesn't cut the link in two.
  assert.deepEqual(speak('Read [Dr. Who notes, part 2](https://x.com/who) first. Then rest.', n).said, ['Read Dr. Who notes, part 2 first.', 'Then rest.'], at);
  // A sentence that ends with a bare address.
  assert.deepEqual(speak('I saved it to file:///Users/me/Documents/Flight%20log.xlsx. You can check it later.', n).said, ['I saved it to.', 'You can check it later.'], at);
  // A long run-on line is said in pieces, never cut inside the link (a space in its name was a cut point).
  const long = 'I went through your folder and pulled together the three things you will need for Saturday morning, including the weight and balance sheet, which you can open from [Weight and balance (C172).xlsx](file:///Users/me/Documents/02%20Aviation%20&%20Civil%20Air%20Patrol/Saturday%20sortie/Weight%20and%20balance%20(C172).xlsx) and print before you leave';
  for (const opts of [{}, { early: true }]) {
    r = speak(long, n, opts);
    assert.equal(r.shown, long, at);
    assert.ok(r.said.length >= 2, `${at}: ${JSON.stringify(r.said)}`);
    for (const s of r.said) assert.doesNotMatch(s, ADDRESSY, `${at} ${JSON.stringify(opts)}: ${s}`);
    assert.equal(r.said.join(' '), 'I went through your folder and pulled together the three things you will need for Saturday morning, including the weight and balance sheet, which you can open from Weight and balance (C172).xlsx and print before you leave', at);
  }
  // A path with spaces in a long line isn't cut in two either.
  const path = 'It is a long line that keeps going without any stop at all and it mentions the file ~/Documents/02 Aviation & Civil Air Patrol/Saturday sortie/Weight and balance.xlsx near the end of the long line ok';
  assert.deepEqual(speak(path, n).said, ['It is a long line that keeps going without any stop at all and it mentions the file near the end of the long line ok'], at);
  // VoiceStudio's short first chunk isn't cut at a comma inside a link's name.
  for (const s of speak('Notes for you: [Briefing, part 2 of 3](file:///Users/me/b.pdf) is ready, and more is coming.', n, { early: true }).said) {
    assert.doesNotMatch(s, ADDRESSY, `${at}: ${s}`);
  }
  // A reply with no links is said as before.
  const plain = 'Bring your logbook and/or your medical. Arrive by 12/14/2026 at 7:30, about 1/2 an hour early.\n- Headset\n- Charts\nSee you then!';
  r = speak(plain, n);
  assert.equal(r.shown, plain, at);
  assert.deepEqual(r.said, ['Bring your logbook and/or your medical.', 'Arrive by 12/14/2026 at 7:30, about 1/2 an hour early.', 'See you then!'], at);
}

// sidekick.mjs says a reply through SpeechText, fed from the same text the bubble gets.
{
  const side = readFileSync(new URL('../sidekick.mjs', import.meta.url), 'utf8');
  assert.match(side, /const spoken = voice && new SpeechText\(\(t\) => voice\.say\(t\)/);
  assert.match(side, /if \(spoken && ev\.type === 'text'\) spoken\.push\(ev\.text\);/);
}
console.log('address tests: all passed');
