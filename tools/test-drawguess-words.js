// Validates the Draw & Guess dictionary without needing Supabase.
// Evaluating the dictionary prefix also catches module-loading errors such
// as accidentally reassigning the const DG_WORDS declaration.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.join(__dirname, '../docs/drawguess.js'), 'utf8');
const dictionarySource = source.split('const DG_COLORS')[0];
let pass = 0;
let fail = 0;

function check(ok, label, extra) {
    ok ? pass++ : fail++;
    console.log((ok ? 'PASS' : 'FAIL') + '  ' + label + (extra ? '  ' + extra : ''));
}
function loadWords(holiday) {
    const context = {
        document: {
            documentElement: {
                classList: { contains: () => holiday }
            }
        }
    };
    vm.runInNewContext(
        dictionarySource + '\n;this.words = DG_WORDS.slice(); this.extra = DG_MORE_WORDS.slice();',
        context
    );
    return context;
}

const normal = loadWords(false);
const holiday = loadWords(true);
const uniqueNormal = new Set(normal.words);
const uniqueHoliday = new Set(holiday.words);
const duplicates = normal.words.filter((word, index, all) => all.indexOf(word) !== index);
const invalid = normal.extra.filter(word => typeof word !== 'string' || !/^[a-z]+$/.test(word));

check(normal.extra.length >= 450, 'the expansion adds at least 450 prompts', String(normal.extra.length));
check(normal.words.length >= 550, 'the normal dictionary has at least 550 prompts', String(normal.words.length));
check(uniqueNormal.size === normal.words.length, 'the normal dictionary has no duplicates', duplicates.join(', '));
check(invalid.length === 0, 'all added prompts are single lowercase words', invalid.join(', '));
check(holiday.words.length === normal.words.length + 10, 'the holiday season adds its ten themed prompts');
check(uniqueHoliday.size === holiday.words.length, 'holiday prompts do not create duplicates');
check(!/DG_WORDS\s*=\s*DG_WORDS\.concat/.test(source), 'the const dictionary is never reassigned');
check((source.match(/const DG_MORE_WORDS\s*=\s*\[/g) || []).length === 1,
    'the expansion is declared exactly once');
for (const word of ['aardvark', 'cat', 'waffle', 'spaceship', 'waterfall', 'basketball', 'unicorn']) {
    const expected = word !== 'aardvark';
    check(normal.words.includes(word) === expected,
        expected ? 'dictionary includes ' + word : 'uncurated words stay out (' + word + ')');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
