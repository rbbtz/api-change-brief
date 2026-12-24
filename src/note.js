// Writes the customer note as plain text. No page code.
(function (root) {
  const ApiDiff = root.ApiDiff || require('./diff.js');
  const day = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    return `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m - 1]} ${d}, ${y}`;
  };
  const parts = {
    must: 'Please update',
    use: 'Please check if you use these fields',
    watch: 'Your code should handle these new cases',
  };

  function write({ api, since, until, checked, groups }) {
    const period = since ? `between ${day(since)} and ${day(until)}` : 'between the two versions';
    const lines = [];
    if (!groups.length) {
      return `Hi,\n\nWe compared the ${api} description ${period} for the ${checked === 1 ? 'one endpoint' : `${checked} endpoints`} you use. We found nothing you need to change.\n\nWe will check again at the next release.`;
    }
    const must = groups.filter((g) => g.level === 'must').length;
    lines.push('Hi,', '', `We compared the ${api} description ${period} for the ${checked === 1 ? 'one endpoint' : `${checked} endpoints`} you use.`);
    lines.push(must
      ? `${must} ${must === 1 ? 'change needs' : 'changes need'} an update on your side. The rest are worth a quick check.`
      : 'Nothing needs an update from every customer. A few changes are worth a quick check against your code.');
    for (const level of ['must', 'use', 'watch']) {
      const mine = groups.filter((g) => g.level === level);
      if (!mine.length) continue;
      lines.push('', parts[level]);
      for (const g of mine) lines.push(`- ${ApiDiff.explain(g)} (${g.endpoints.slice(0, 2).join(', ')}${g.endpoints.length > 2 ? ` and ${g.endpoints.length - 2} more` : ''})`);
    }
    lines.push('', 'Reply here with any question and we will go through it together.');
    return lines.join('\n');
  }
  root.Note = { write, day };
  if (typeof module !== 'undefined') module.exports = root.Note;
})(typeof window !== 'undefined' ? window : globalThis);
