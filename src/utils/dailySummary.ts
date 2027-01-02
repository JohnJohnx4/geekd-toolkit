export type Summary = {
  day: string;
  poster: string;
  has_count: boolean;
  bills: number;
  coins: number;
  deposits: number;
  rolls: Record<string, number>;
  counts: Record<string, number> | null;
  movements: Record<string, [number, number]> | null;
  open: number;
  completed: number;
  needed: number;
  review: number;
};
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const amount = (n: number | undefined) => (n === undefined ? 'Not counted' : usd.format(n));
export function dailyEmbed(r: Summary) {
  return {
    title: "GEEK'd Orlando · Safe summary · " + r.day,
    color: 0x00072a,
    description: 'Estimated safe total: **' + amount(r.bills + r.coins + r.deposits) + '**',
    fields: [
      { name: 'Buy Cash', value: amount(r.bills), inline: true },
      { name: 'Unbanked deposits', value: amount(r.deposits), inline: true },
      {
        name: 'Coin rolls',
        value:
          ['25', '10', '5', '1'].map((d, i) => 'QDNP'[i] + (r.rolls[d] || 0)).join(' ') +
          ' · ' +
          amount(r.coins),
        inline: true,
      },
      {
        name: 'Cash movements',
        value:
          Object.entries(r.movements || {})
            .map(
              ([kind, [incoming, outgoing]]) =>
                kind + ': ' + amount(incoming) + ' in / ' + amount(outgoing) + ' out',
            )
            .join('\n') || 'None',
      },
      { name: 'Opening', value: amount(r.counts?.opening), inline: true },
      { name: 'Closing', value: amount(r.counts?.closing), inline: true },
      {
        name: 'Buys',
        value:
          r.completed +
          ' completed · ' +
          r.open +
          ' open · ' +
          r.review +
          ' pending review\nCash needed (excluding holds): ' +
          amount(r.needed),
      },
    ],
    footer: { text: 'Posted by ' + r.poster },
  };
}
