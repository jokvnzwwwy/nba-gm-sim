// Preact 11 不再自動替數字樣式加上 px；這裡統一補上（行為和 Preact 10 相同）。
import { options } from 'preact';

const UNITLESS = /acit|ex(?:s|g|n|p|$)|rph|grid|ows|mnc|ntw|ine[ch]|zoo|^ord|itera/i;
const prev = options.vnode;
options.vnode = (vnode) => {
  const props = vnode.props as { style?: unknown } | null;
  if (typeof vnode.type === 'string' && props && props.style && typeof props.style === 'object') {
    const s = props.style as Record<string, unknown>;
    let out: Record<string, unknown> | null = null;
    for (const k in s) {
      const v = s[k];
      if (typeof v === 'number' && v !== 0 && k[0] !== '-' && !UNITLESS.test(k)) (out ??= { ...s })[k] = `${v}px`;
    }
    if (out) props.style = out;
  }
  prev?.(vnode);
};
