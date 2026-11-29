const { execFileSync } = require('node:child_process');

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

function formatRange(range) {
  const commits = git('log', '--no-merges', '--format=%h%x09%s', range).split('\n').filter(Boolean);
  return commits.map((line) => {
    const [hash, subject] = line.split('\t');
    return `- ${subject.replace(/[\\`*_<>]/g, '\\$&')} (${hash})`;
  });
}

const allTags = git('tag', '--merged', 'HEAD', '--sort=-version:refname').split('\n');
const tags = allTags.filter((tag) => /^v\d+\.\d+\.\d+$/.test(tag));
const headings = [];
const unreleased = formatRange(tags.length ? `${tags[0]}..HEAD` : 'HEAD');
if (unreleased.length) headings.push(['## 未发布', ...unreleased]);
for (const [index, tag] of tags.entries()) {
  const previous = tags[index + 1];
  headings.push([`## ${tag}`, ...formatRange(previous ? `${previous}..${tag}` : tag)]);
}
process.stdout.write(
  '# 更新日志\n\n' +
    headings.map(([title, ...lines]) => `${title}\n\n${lines.join('\n')}`).join('\n\n') +
    '\n',
);
