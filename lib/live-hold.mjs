// Real money: quote only a market that is open, has orders on both sides close together, and sits near its last trade.
export function liveHold({ status, last, bid, ask, mkt, notInUS }) {
  if (mkt === 2 && !notInUS) return 'SLIP cannot be bought in the US yet; run live_setup with not_in_us if that is true for you, or use market 1';
  if (status !== 'open') return 'the market is not open for trading yet';
  if (!(bid > 0 && ask > 0)) return 'the book needs both buy and sell orders';
  const mid = (bid + ask) / 2;
  if (!(ask > bid) || (ask - bid) / mid > 0.03) return 'the gap between buy and sell orders is over 3%';
  if (!(last > 0) || Math.abs(mid / last - 1) > 0.05) return 'the book is more than 5% from the last trade';
  return '';
}
