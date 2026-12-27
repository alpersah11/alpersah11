import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const [, , login, output = '.'] = process.argv;
assert(login, 'Pass a GitHub login and an output directory');
const query = `query($login: String!) {
  user(login: $login) {
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date weekday contributionCount contributionLevel } }
      }
    }
  }
}`;
const result = JSON.parse(execFileSync('gh', [
  'api', 'graphql', '-f', 'query=' + query, '-f', 'login=' + login,
], { encoding: 'utf8' }));

const { weeks, totalContributions } = result.data.user.contributionsCollection.contributionCalendar;
const days = weeks.flatMap((week, x) => week.contributionDays.map(day => ({ ...day, x, y: day.weekday })));
assert(days.length >= 365 && days.length <= 371);
assert.equal(days.reduce((sum, day) => sum + day.contributionCount, 0), totalContributions);
let longest = 0, streak = 0, peak = 0, active = 0;
for (const { contributionCount: count } of days) {
  streak = count ? streak + 1 : 0;
  longest = Math.max(streak, longest);
  peak = Math.max(count, peak);
  if (count) active++;
}

// Move left to right, sweeping each active column from its nearer end.
// Each point is one grid step, so the tail follows at a constant speed.
const tail = 9;
const route = [];
let row = 3;
for (let x = -2; x < weeks.length + tail + 2; x++) {
  route.push([x, row]);
  const targets = weeks[x]?.contributionDays.filter(d => d.contributionCount).map(d => d.weekday);
  if (!targets?.length) continue;
  const top = Math.min(...targets), bottom = Math.max(...targets);
  const ends = row - top <= bottom - row ? [top, bottom] : [bottom, top];
  for (const end of ends) {
    while (row !== end) {
      row += Math.sign(end - row);
      route.push([x, row]);
    }
  }
}
const visits = new Map(route.map(([x,y], i) => [x + ',' + y, i]));
const step = 0.13;
const duration = (route.length - 1) * step;
const percent = i => (100 * i / (route.length - 1)).toFixed(3) + '%';
const months = ['Oca','Şub','Mar','Nis','May','Haz','Tem','Ağu','Eyl','Eki','Kas','Ara'];
const palette = {
  FIRST_QUARTILE: '#498468', SECOND_QUARTILE: '#71ae77',
  THIRD_QUARTILE: '#a2da7a', FOURTH_QUARTILE: '#dcf790',
};
const cream = '#fff5da', lime = '#d8f38e', orange = '#ff9757';
const metrics = [
  ['Toplam katkı', totalContributions, lime,
    '<path d="M12 1v22M1 12h22M4 4l16 16M20 4L4 20" stroke-width="3.5"/>'],
  ['Aktif gün', active, cream,
    '<rect x="2" y="4" width="20" height="18" rx="3"/><path d="M2 10h20M7 2v5M17 2v5M8 16l3 3 5-6"/>'],
  ['En uzun seri', longest + ' gün', orange,
    '<path d="M12 22C3 22 1 13 7 7Q7 12 10 12Q14 8 12 1Q19 5 20 13Q21 22 12 22Z" fill="currentColor"/><path d="M9 19Q9 17 13 13Q17 19 13 21H11Z" fill="#1d4033" stroke="none"/>'],
  ['Günlük rekor', peak, cream,
    '<path d="M6 3h12v6a6 6 0 0 1-12 0ZM6 5H1q0 7 6 7M18 5h5q0 7-6 7M12 16v5M7 22h10"/>'],
];
const summary = metrics.map(([name, value]) => name + ' ' + value).join(', ');
console.log(days[0].date, days.at(-1).date, summary);

function render(mobile) {
  const pitch = 20, width = weeks.length * pitch + 80, height = mobile ? 670 : 350;
  const y0 = height - 168;
  const px = x => 50 + pitch * x;
  const py = y => y0 + pitch * y;
  const parts = [];
  const css = [];
  const columns = mobile ? 2 : 4;
  const colWidth = (width - 60) / columns;
  metrics.forEach(([label, value, color, icon], i) => {
    const x = 30 + (i % columns + .5) * colWidth;
    const y = mobile ? 57 + Math.floor(i / 2) * 178 : 43;
    const scale = mobile ? 1.85 : 1;
    const iconX = -(label.length * 5.1 + 21);
    parts.push(`<g transform="translate(${x} ${y}) scale(${scale})">
  <g transform="translate(${iconX} -18)" fill="none" color="${color}" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${icon}</g>
  <text x="17" fill="#d7e6d7" font-size="21">${label}</text>
  <text y="57" fill="${color}" font-size="48" font-weight="bold">${value}</text>
</g>`);
    if (i % columns !== 0) parts.push(`<path d="M${x-colWidth/2} ${y-12}v${scale*69}" stroke="#496953" stroke-width="2"/>`);
  });
  const line = mobile ? 380 : 126;
  parts.push(`<path d="M40 ${line}H${width-40}" stroke="#496953" stroke-width="2"/>`);

  let previous = -10;
  for (const { date, x, y, contributionCount, contributionLevel } of days) {
    const [,month,day] = date.split('-').map(Number);
    if (day === 1 && x - previous >= (mobile ? 7 : 3) && x < weeks.length - 1) {
      parts.push(`<text x="${px(x)+7}" y="${y0-(mobile?39:22)}" font-size="${mobile?38:18}" fill="#c0d5c1">${months[month-1]}</text>`);
      previous = x;
    }
    const square = `x="${px(x)-8}" y="${py(y)-8}" width="16" height="16" rx="4"`;
    parts.push(`<rect ${square} fill="#325645"/>`);
    if (!contributionCount) continue;
    const at = visits.get(x + ',' + y);
    assert(at !== undefined && palette[contributionLevel]);
    parts.push(`<rect ${square} class="food" fill="${palette[contributionLevel]}" style="animation-name:e${at}"/>`);
    css.push(`@keyframes e${at}{0%,${percent(at-0.3)}{opacity:1}${percent(at)},${percent(route.length-5)}{opacity:0}100%{opacity:1}}`);
  }
  // One shared animation for all segments. Clip the entrance and exit to the board.
  css.push('@keyframes move{' + route.map(([x,y],i) =>
    `${percent(i)}{transform:translate(${px(x)}px,${py(y)}px)}`).join('') + '}');
  parts.push(`<clipPath id="board"><rect x="26" y="${y0-18}" width="${width-52}" height="157"/></clipPath><g clip-path="url(#board)" class="snake">`);
  for (let i = tail; i >= 1; --i) {
    const size = 19 - Math.max(0, i - 4) * 1.8;
    parts.push(`<rect class="part" style="animation-delay:${(i*step).toFixed(2)}s" x="${-size/2}" y="${-size/2}" width="${size}" height="${size}" rx="6" fill="${i%3===0?'#ffcd85':orange}"/>`);
  }
  const turns = route.map(([x,y],i) => {
    const next = route[i+1];
    const angle = !next || next[0] !== x ? 0 : next[1] > y ? 90 : -90;
    return percent(i) + '{transform:rotate(' + angle + 'deg)}';
  });
  css.push('@keyframes turn{' + turns.join('') + '}');
  parts.push(`<g class="part"><g class="face">
  <path d="M9 0h6l3-3m-3 3 3 3" fill="none" stroke="#ff836a" stroke-width="2"/>
  <rect x="-11" y="-11" width="22" height="22" rx="8" fill="${orange}" stroke="#1d4033" stroke-width="1.5"/>
  <circle cx="4" cy="-5" r="3" fill="#152d25"/><circle cx="4" cy="5" r="3" fill="#152d25"/>
</g></g></g>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Arial, sans-serif" text-anchor="middle" role="img">
<title>${summary}</title>
<style>
.part,.face,.food{animation-duration:${duration.toFixed(2)}s;animation-iteration-count:infinite;animation-timing-function:linear;animation-fill-mode:both}
.part{animation-name:move}.face{animation-name:turn;animation-timing-function:step-end}
@media(prefers-reduced-motion:reduce){.snake{display:none}.food,.part,.face{animation:none!important}}
${css.join('\n')}
</style>
<rect width="100%" height="100%" rx="26" fill="#1d4033"/>
${parts.join('\n')}
</svg>\n`;
}
writeFileSync(join(output, 'activity.svg'), render(false));
writeFileSync(join(output, 'activity-mobile.svg'), render(true));
