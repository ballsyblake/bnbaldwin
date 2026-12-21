// Hacklab content: modules 0 to 2 (rules, terminal, encoding and crypto).
(function () {
  'use strict';
  var H = window.Hack;
  H.modules = H.modules || [];

  function rot(s, n) {
    return s.replace(/[a-z]/gi, function (c) {
      var b = c <= 'Z' ? 65 : 97;
      return String.fromCharCode((c.charCodeAt(0) - b + n + 26) % 26 + b);
    });
  }
  function toHex(s) { return s.split('').map(function (c) { return c.charCodeAt(0).toString(16).padStart(2, '0'); }).join(''); }
  function rng(seed) { return function () { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }; }
  H.util = { rot: rot, toHex: toHex, rng: rng };

  // ---------------------------------------------------------------- 0
  H.modules.push({
    id: 'rules', num: 0, color: '#64748b', title: 'Rules of the game', tag: 'What hacking is, and how to stay legal doing it.',
    lesson:
      '<p><b>Hacking</b> is finding the gap between what a system was <i>meant</i> to do and what it <i>actually</i> does, then using that gap. ' +
      'Security people do exactly the same thing as criminals. The only difference is <b>permission</b>.</p>' +
      '<div class="concept"><h3>The three hats</h3><ul>' +
      '<li><b>White hat:</b> tests with written permission, reports what they find. This is a job: penetration tester, bug bounty hunter, security engineer.</li>' +
      '<li><b>Black hat:</b> breaks in without permission. A crime, even if "just looking".</li>' +
      '<li><b>Grey hat:</b> breaks in without permission but means well. Still a crime.</li></ul></div>' +
      '<div class="concept warn"><h3>The law (Australia)</h3><p>Part 10.7 of the <i>Criminal Code Act 1995</i> makes unauthorised access to, modification of, or impairment of computer data an offence, with up to 10 years in prison for the serious ones. ' +
      'States have their own versions. Most countries have similar laws (the UK Computer Misuse Act, the US CFAA). "I didn\'t change anything" is not a defence.</p></div>' +
      '<div class="concept"><h3>Where you <i>can</i> hack</h3><ul>' +
      '<li>Your own computers, VMs and code.</li>' +
      '<li>Practice platforms built to be attacked (this app, and the ones listed in module 6).</li>' +
      '<li>Bug bounty programs, but only targets listed <b>in scope</b>, following their rules.</li>' +
      '<li>A client\'s systems with a signed contract that says what, when and how.</li></ul></div>' +
      '<div class="concept"><h3>How a CTF works</h3><p>CTF means <b>Capture The Flag</b>. Each challenge hides a secret string called a flag, like <code>FLAG{example}</code>. ' +
      'Find it by attacking the target, paste it in, get points. Every challenge here works that way. Hints cost a little XP but never block you.</p></div>',
    challenges: [{
      id: 'rules-quiz', title: 'Know the rules', xp: 50, type: 'quiz',
      brief: '<p>Answer all three correctly to capture this one.</p>',
      quiz: [
        { q: 'You notice your school\'s website shows other students\' grades if you change a number in the URL. What should you do?', options: ['Download them all to prove the point', 'Report it to the school without accessing more data', 'Post about it so they fix it faster'], answer: 1, why: 'Stop, don\'t dig further, report it privately. Accessing more records would be unauthorised access.', hint: 'Think about what proves good faith without harming anyone.' },
        { q: 'A bug bounty program lists app.example.com as in scope. Can you test mail.example.com?', options: ['Yes, same company', 'Only if you don\'t break anything', 'No, it is out of scope'], answer: 2, why: 'Scope is the contract. Anything not listed is off limits, even on the same domain.', hint: 'Scope is a written list, not a vibe.' },
        { q: 'What separates a penetration tester from a criminal hacker?', options: ['Better tools', 'Written permission', 'They only look, never change things'], answer: 1, why: 'Same skills, same tools. Permission is the whole difference.', hint: 'Looking without permission is already an offence.' }
      ],
      learned: '<p>Every technique in this app is one you will only ever use on systems you own or are authorised to test. Keep that habit and these skills can become a career.</p>'
    }]
  });

  // ---------------------------------------------------------------- 1
  function authLog() {
    var r = rng(7), out = [], users = ['root', 'admin', 'test', 'oracle', 'ubuntu', 'pi', 'git', 'postgres'];
    var ips = ['185.220.101.4', '45.133.1.88', '92.118.39.12', '61.177.172.60', '218.92.0.31'];
    for (var i = 0; i < 480; i++) {
      var mm = String(Math.floor(i / 20)).padStart(2, '0'), ss = String(Math.floor(r() * 60)).padStart(2, '0');
      var t = 'Dec 19 03:' + mm + ':' + ss + ' web01 sshd[' + (2000 + i) + ']: ';
      var ip = ips[Math.floor(r() * ips.length)];
      if (i === 301) out.push(t + 'Accepted password for backup from 203.0.113.77 port 51122 ssh2');
      else if (i % 9 === 0) out.push(t + 'Invalid user ' + users[Math.floor(r() * users.length)] + ' from ' + ip + ' port ' + (40000 + Math.floor(r() * 20000)));
      else out.push(t + 'Failed password for ' + users[Math.floor(r() * users.length)] + ' from ' + ip + ' port ' + (40000 + Math.floor(r() * 20000)) + ' ssh2');
    }
    return out.join('\n');
  }

  H.modules.push({
    id: 'terminal', num: 1, color: '#16a34a', title: 'The terminal', tag: 'Move around a Linux box, read files, find hidden things.',
    lesson:
      '<p>Most servers on the internet run <b>Linux</b>, and most hacking tools run in a <b>terminal</b>: a text window where you type commands instead of clicking. ' +
      'Getting fast here is the single most useful skill you can build.</p>' +
      '<div class="concept"><h3>Where am I?</h3><p>Files live in a tree of folders (directories) starting at <code>/</code>, the root. ' +
      'Your home folder is <code>/home/student</code>, shortened to <code>~</code>. <code>..</code> means "the folder above".</p>' +
      '<pre>pwd            # print working directory\nls             # list files here\ncd notes       # go into notes\ncd ..          # go back up\ncat readme.txt # print a file</pre></div>' +
      '<div class="concept"><h3>Hidden files</h3><p>Any name starting with a dot, like <code>.ssh</code>, is hidden from a plain <code>ls</code>. <code>ls -a</code> shows everything. Config files and forgotten secrets love to hide here.</p></div>' +
      '<div class="concept"><h3>Searching</h3><pre>grep Failed auth.log         # lines containing "Failed"\ngrep -i password notes.txt   # -i ignores case\nfind / -name "*.txt"         # every .txt file on the system\ncat auth.log | grep root | wc -l   # pipes chain commands</pre>' +
      '<p>The <code>|</code> (pipe) sends one command\'s output into the next. <code>wc -l</code> counts lines.</p></div>' +
      '<div class="concept"><h3>Permissions</h3><p><code>ls -l</code> shows a code like <code>-rw-r-----</code>. After the first character it is three groups of <b>r</b>ead, <b>w</b>rite, e<b>x</b>ecute: ' +
      'for the <b>owner</b>, the file\'s <b>group</b>, and <b>everyone else</b>. <code>id</code> shows which groups you are in. Misconfigured permissions are a classic way in.</p></div>',
    challenges: [
      {
        id: 'term-1', title: 'First steps', xp: 50, type: 'shell',
        brief: '<p>You have a shell on a practice box. Look around your home folder and read what you find.</p>',
        shell: { fs: {
          '/home/student/readme.txt': 'Welcome to the lab.\nYour first flag is in the notes folder.\nTry: ls, cd notes, cat <file>',
          '/home/student/notes/shopping.txt': 'milk\ncoffee\nmore coffee',
          '/home/student/notes/todo.txt': '- learn linux\n- FLAG{y0u_can_n4vigate}\n- learn to hack (legally)'
        } },
        flag: 'FLAG{y0u_can_n4vigate}',
        hints: ['Start with <code>ls</code> to see what is in the current folder, then <code>cat readme.txt</code>.', 'Run <code>cd notes</code>, then <code>ls</code>, then <code>cat todo.txt</code>.'],
        learned: '<p>You used <code>ls</code>, <code>cd</code> and <code>cat</code>, the three commands you will type more than any others. On a real engagement the first thing a tester does after getting a shell is exactly this: look around.</p>'
      },
      {
        id: 'term-2', title: 'Tidied away', xp: 75, type: 'shell',
        brief: '<p>The last intern left a note saying they "tidied away" their old passwords somewhere in <code>projects</code>. Nothing shows up. Look harder.</p>',
        shell: { fs: {
          '/home/student/projects/website/index.html': '<h1>Coming soon</h1>',
          '/home/student/projects/website/style.css': 'body { color: hotpink; }',
          '/home/student/projects/notes.txt': 'I tidied my old stuff away so nobody would see it. - intern',
          '/home/student/projects/.old/.creds.txt': 'wifi: Password123\nadmin panel: FLAG{d0t_files_h1de_n0thing}',
          '/home/student/projects/.old/readme': 'nothing here, honest'
        } },
        flag: 'FLAG{d0t_files_h1de_n0thing}',
        hints: ['Names starting with a dot are hidden. Which <code>ls</code> option shows them?', '<code>cd projects</code> then <code>ls -a</code>. Then do it again inside the hidden folder.'],
        learned: '<p>Hidden files are not protected, just not shown by default. Attackers always run <code>ls -a</code>. Real-world leaks often come from dot files like <code>.env</code> (app secrets) or <code>.git</code> (full source history) left on servers.</p><p><b>Defence:</b> never store secrets in plain text files. Use a password manager or a secrets vault, and delete what you no longer need.</p>'
      },
      {
        id: 'term-3', title: 'Read the logs', xp: 100, type: 'shell',
        brief: '<p>This web server was hammered by password-guessing bots overnight. One of them got in. The log is at <code>/var/log/auth.log</code> and has hundreds of lines.</p><p>Find the IP address that logged in <b>successfully</b>. The flag is <code>FLAG{that.ip.address}</code>.</p>',
        shell: function () { return { fs: { '/var/log/auth.log': authLog(), '/home/student/hint.txt': 'Successful SSH logins say "Accepted". Failed ones say "Failed".' } }; },
        flag: 'FLAG{203.0.113.77}',
        hints: ['Scrolling 480 lines is slow. <code>grep</code> prints only lines that contain a word.', 'Try <code>grep Accepted /var/log/auth.log</code>.'],
        learned: '<p>You just did <b>log analysis</b>, the bread and butter of defenders (the "blue team"). Hundreds of <code>Failed password</code> lines from a few IPs is a <b>brute-force attack</b>: bots trying common usernames and passwords. One <code>Accepted</code> line for <code>backup</code> means a weak password worked.</p><p>Bonus: <code>grep Failed /var/log/auth.log | wc -l</code> counts the attempts.</p><p><b>Defence:</b> SSH keys instead of passwords, tools like fail2ban that block repeat offenders, and alerts on logins from unknown IPs.</p>'
      },
      {
        id: 'term-4', title: 'Permission denied', xp: 125, type: 'shell',
        brief: '<p>The payroll flag is in <code>/opt/payroll/flag.txt</code>, but only root can read it. Admins are human, though. Rumour says they keep <b>.bak</b> backup copies of things.</p>',
        shell: { groups: ['student', 'staff'], fs: {
          '/opt/payroll/': { owner: 'root', mode: 'drwxr-xr-x' },
          '/opt/payroll/flag.txt': { content: 'FLAG{b4ckups_l3ak_s3crets}', owner: 'root', mode: '-rw-------' },
          '/root/': { owner: 'root', mode: 'drwx------' },
          '/root/todo.txt': { content: 'nice try', owner: 'root', mode: '-rw-------' },
          '/var/backups/': { owner: 'root', mode: 'drwxr-xr-x' },
          '/var/backups/apt.bak': { content: 'package list', owner: 'root', mode: '-rw-r--r--' },
          '/var/backups/payroll/': { owner: 'root', group: 'staff', mode: 'drwxr-x---' },
          '/var/backups/payroll/flag.txt.bak': { content: 'FLAG{b4ckups_l3ak_s3crets}', owner: 'root', group: 'staff', mode: '-rw-r-----' },
          '/home/student/note.txt': 'Reminder from IT: backups run nightly.'
        } },
        flag: 'FLAG{b4ckups_l3ak_s3crets}',
        hints: ['<code>find</code> can search the whole system by name. Use <code>*</code> as a wildcard.', 'Run <code>find / -name "*.bak"</code>, then <code>ls -l</code> the file you find and compare its group to <code>id</code>.'],
        learned: '<p>The original file was locked to root (<code>-rw-------</code>), but the backup was readable by the <b>staff</b> group (<code>-rw-r-----</code>), and <code>id</code> shows you are in staff. Same secret, weaker lock.</p><p>This pattern is everywhere: backups, exports, logs and caches that copy sensitive data but not its protections. Testers hunt for them during <b>privilege escalation</b>, the step after getting a foothold.</p><p><b>Defence:</b> backups need the same (or stricter) permissions as the original. Least privilege: only put users in groups they need.</p>'
      }
    ]
  });

  // ---------------------------------------------------------------- 2
  var CAESAR_SHIFT = 11;
  var CAESAR_PLAIN = 'Agent, the drop is moved to pier nine. Code: FLAG{brute_force_all_25}';
  var XOR_KEY = 0x5a;
  var XOR_PLAIN = 'FLAG{x0r_kn0wn_pl4intext}';

  H.modules.push({
    id: 'crypto', num: 2, color: '#7c3aed', title: 'Encoding and crypto', tag: 'Base64, hex, ciphers, XOR, and why encoding is not encryption.',
    lesson:
      '<p>Computers store everything as numbers. Text is just numbers with an agreed meaning: in <b>ASCII</b>, <code>A</code> is 65, <code>a</code> is 97. Three ideas get confused constantly, and hackers profit from the confusion:</p>' +
      '<div class="concept"><h3>Encoding: no secret at all</h3><p>Rewrites data in another format so it survives transport. Anyone can reverse it.</p><ul>' +
      '<li><b>Hex</b>: each byte as two characters 0-9 a-f. <code>Hi</code> = <code>4869</code>.</li>' +
      '<li><b>Base64</b>: bytes as letters, digits, <code>+</code> and <code>/</code>, often ending in <code>=</code>. <code>Hi</code> = <code>SGk=</code>. Spot it by that alphabet and the padding.</li></ul>' +
      '<pre>echo SGk= | base64 -d     # decode base64\necho 4869 | xxd -r -p     # decode hex</pre></div>' +
      '<div class="concept"><h3>Encryption: needs a key</h3><p>Scrambles data so only someone with the key can read it. Old ciphers are easy to break:</p><ul>' +
      '<li><b>Caesar cipher</b>: shift every letter by a fixed amount. Only 25 possible shifts, so just try them all (a <b>brute-force</b> attack). <b>ROT13</b> is Caesar with shift 13.</li>' +
      '<li><b>XOR</b>: combine each byte with a key byte. Same operation encrypts and decrypts. With a one-byte key there are only 256 keys, and if you know any of the plaintext you can work the key out directly.</li></ul>' +
      '<p>Modern encryption (AES, ChaCha20) has keys so large that brute force is hopeless. Attackers go after how it is <i>used</i> instead.</p></div>' +
      '<div class="concept"><h3>Hashing: one-way</h3><p>Turns data into a fixed-size fingerprint that can\'t be reversed. Used for passwords. That\'s module 3.</p></div>',
    challenges: [
      {
        id: 'crypto-1', title: 'Intercepted', xp: 60, type: 'shell',
        brief: '<p>You captured a message sent by a careless app. The developer says it is "encrypted". Read it.</p>',
        shell: function () { return { fs: { '/home/student/intercepted/msg1.txt': H.b64encode('Meet at the docks at 9. FLAG{base64_is_not_encryption}') } }; },
        flag: 'FLAG{base64_is_not_encryption}',
        hints: ['Letters, digits, maybe <code>=</code> on the end? That is base64.', '<code>cat intercepted/msg1.txt | base64 -d</code>'],
        learned: '<p>Base64 has no key, so it hides nothing. You will see it everywhere: in web tokens, email attachments, and HTTP Basic login headers (where it "protects" the username and password). Whenever you see a blob that looks like base64, decode it.</p>'
      },
      {
        id: 'crypto-2', title: 'Hex dump', xp: 60, type: 'shell',
        brief: '<p>A memory dump from a crashed program was saved as hex. Something readable is in there.</p>',
        shell: function () { return { fs: { '/home/student/dump.hex': H.util.toHex('FLAG{h3x_is_just_numb3rs}') } }; },
        flag: 'FLAG{h3x_is_just_numb3rs}',
        hints: ['Hex uses only 0-9 and a-f. Two characters make one byte.', '<code>cat dump.hex | xxd -r -p</code> turns hex back into text.'],
        learned: '<p><code>46</code> is hex for 70, which is ASCII <code>F</code>. Hex is how you look at raw bytes: network packets, files, memory. Tools like <code>xxd</code>, Wireshark and debuggers all speak it.</p>'
      },
      {
        id: 'crypto-3', title: 'ROT13', xp: 75, type: 'shell',
        brief: '<p>An old forum hides spoilers with ROT13: every letter moved 13 places along the alphabet. Moving 13 again brings it back. Decode the note with <code>tr</code>, which swaps characters.</p>',
        shell: function () { return { fs: { '/home/student/spoiler.txt': H.util.rot('The butler did it. FLAG{rot13_is_a_toy}', 13) } }; },
        flag: 'FLAG{rot13_is_a_toy}',
        hints: ['<code>tr \'A-Z\' \'N-ZA-M\'</code> maps A to N, B to O and so on. You need lower case too.', "<code>cat spoiler.txt | tr 'A-Za-z' 'N-ZA-Mn-za-m'</code>"],
        learned: '<p><code>tr</code> mapped A-M to N-Z and N-Z to A-M. That is the whole cipher. Notice <code>SYNT</code> became <code>FLAG</code>: once you know one word of the plaintext, simple ciphers fall apart.</p>'
      },
      {
        id: 'crypto-4', title: 'Caesar, unknown shift', xp: 90, type: 'widget',
        brief: '<p>This message uses a Caesar cipher, but nobody told you the shift. There are only 25 options. Try them.</p>',
        widget: function (el) {
          var ct = rot(CAESAR_PLAIN, CAESAR_SHIFT);
          el.innerHTML = '<div class="tool"><label>Ciphertext</label><pre class="ct"></pre>' +
            '<label for="sh">Shift back by <b id="shv">0</b></label><input type="range" id="sh" min="0" max="25" value="0">' +
            '<label>Result</label><pre class="pt" id="pt"></pre></div>';
          el.querySelector('.ct').textContent = ct;
          var s = el.querySelector('#sh'), pt = el.querySelector('#pt'), v = el.querySelector('#shv');
          function upd() { v.textContent = s.value; pt.textContent = rot(ct, -s.value); }
          s.addEventListener('input', upd); upd();
        },
        flag: 'FLAG{brute_force_all_25}',
        hints: ['Drag the slider until the result looks like English.', 'Look for the shift that turns the start of the flag into <code>FLAG{</code>.'],
        learned: '<p>You performed a <b>brute-force attack</b>: try every key until one works. It only took seconds because the <b>keyspace</b> (number of possible keys) is 25. A modern AES-256 key has about 10<sup>77</sup> possibilities. Trying a trillion trillion keys a second would still take far longer than the age of the universe. Big keyspaces are what make real encryption strong.</p>'
      },
      {
        id: 'crypto-5', title: 'Known plaintext XOR', xp: 120, type: 'widget',
        brief: '<p>A malware sample hides its config by XOR-ing every byte with the same secret key byte (0 to 255). You know every flag starts with <code>FLAG{</code>. Find the key and read the config.</p>' +
          '<p class="muted">XOR compares bits: 1 if they differ, 0 if they match. If <code>plain XOR key = cipher</code>, then <code>plain XOR cipher = key</code>.</p>',
        widget: function (el) {
          var ct = XOR_PLAIN.split('').map(function (c) { return c.charCodeAt(0) ^ XOR_KEY; });
          el.innerHTML = '<div class="tool"><label>Ciphertext bytes (hex)</label><pre class="ct">' + ct.map(function (b) { return b.toString(16).padStart(2, '0'); }).join(' ') + '</pre>' +
            '<div class="xorcalc"><b>XOR calculator</b> <input id="xa" value="46" size="3" aria-label="Hex A"> XOR <input id="xb" value="00" size="3" aria-label="Hex B"> = <code id="xr"></code><span class="muted"> (hex; F is 46)</span></div>' +
            '<label for="k">Key: <b id="kv"></b></label><input type="range" id="k" min="0" max="255" value="0"><input type="number" id="kn" min="0" max="255" value="0" aria-label="Key number">' +
            '<label>Decrypted</label><pre class="pt" id="pt"></pre></div>';
          var k = el.querySelector('#k'), kn = el.querySelector('#kn'), pt = el.querySelector('#pt'), kv = el.querySelector('#kv');
          function upd(val) {
            val = Math.max(0, Math.min(255, parseInt(val, 10) || 0));
            k.value = kn.value = val;
            kv.textContent = val + ' (hex ' + val.toString(16).padStart(2, '0') + ')';
            pt.textContent = ct.map(function (b) { var c = b ^ val; return c >= 32 && c < 127 ? String.fromCharCode(c) : '.'; }).join('');
          }
          k.addEventListener('input', function () { upd(k.value); });
          kn.addEventListener('input', function () { upd(kn.value); });
          var xa = el.querySelector('#xa'), xb = el.querySelector('#xb'), xr = el.querySelector('#xr');
          function calc() { var r = (parseInt(xa.value, 16) || 0) ^ (parseInt(xb.value, 16) || 0); xr.textContent = r.toString(16).padStart(2, '0') + ' = ' + r + ' decimal'; }
          xa.addEventListener('input', calc); xb.addEventListener('input', calc);
          calc(); upd(0);
        },
        flag: XOR_PLAIN,
        hints: ['The first ciphertext byte is <code>F</code> XOR key. <code>F</code> is hex 46.', 'Put 46 and the first ciphertext byte (1c) into the calculator. The answer is the key in hex; type it in decimal in the key box.'],
        learned: '<p>This is a <b>known-plaintext attack</b>. Because you knew what part of the message said, one XOR revealed the key without guessing. Real malware analysts do this daily, since lots of malware hides strings with single-byte XOR.</p><p>It also shows why reusing a key is fatal: in the Second World War, predictable phrases like weather reports helped Allied codebreakers attack Enigma.</p>'
      }
    ]
  });
})();
