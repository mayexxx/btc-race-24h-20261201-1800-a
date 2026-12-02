import { runBars, BPS } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const LOOKBACK_BARS = 30;
const ENTRY_BPS = 40n;
const TAKE_PROFIT_BPS = 200n;
const STOP_LOSS_BPS = 100n;
const MAX_HOLD_BARS = 240;
const COOLDOWN_BARS = 30;
const MAX_SLIPPAGE_BPS = 300;

const closes: bigint[] = [];
let entryBar = -1;
let lastExitBar = -COOLDOWN_BARS;

await runBars({
  onBatch(state, batch) {
    const bar = batch.bars.find((item) => item.symbol === SYMBOL);
    if (!bar) return [];
    const close = BigInt(bar.c);
    closes.push(close);
    for (const fill of batch.fills) {
      if (fill.symbol !== SYMBOL || fill.status !== 'filled') continue;
      if (fill.side === 'buy') entryBar = batch.seq;
      else { entryBar = -1; lastExitBar = batch.seq; }
    }
    // The account cost includes the entry fee; compare it with the marked position value.
    const position = state.positions.get(SYMBOL);
    if (position) {
      const value = state.value(SYMBOL, position.qty, close);
      if (value * BPS >= position.cost * (BPS + TAKE_PROFIT_BPS) ||
          value * BPS <= position.cost * (BPS - STOP_LOSS_BPS) ||
          (entryBar >= 0 && batch.seq - entryBar >= MAX_HOLD_BARS)) {
        return [{ side: 'sell', symbol: SYMBOL, qty: position.qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
      return [];
    }
    if (!state.warmingUp && batch.seq - lastExitBar >= COOLDOWN_BARS && closes.length > LOOKBACK_BARS) {
      const previous = closes[closes.length - 1 - LOOKBACK_BARS];
      if (close * BPS >= previous * (BPS + ENTRY_BPS)) {
        return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: state.cash, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
    }
    return [];
  },
});
